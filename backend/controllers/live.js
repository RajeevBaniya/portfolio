// The live chat between a waiting visitor and Rajeev, over WebSocket. While Rajeev is in it, the
// visitor's chat sends messages here and not to Jeeva.
import { saveReply } from "../models/handoff.js";
import { sendReplyEmail } from "../services/email.js";
import { checkOwner, audit } from "../middleware/owner.js";
import { findForVisitor, findForOwner } from "./handoff.js";

const MAX_TEXT = 2000;
const MAX_KEPT = 100;
const PER_MINUTE = 30;
const REMEMBER_END_MS = 10 * 60_000;
const GOING_AWAY = 1001; // the browser's code for a closed, refreshed or left page
// Close codes the pages understand.
const BAD_REQUEST = 4000;
const SIGN_IN_AGAIN = 4001;
const CANNOT_REPLY = 4003;
const NOT_FOUND = 4004;
const REPLACED = 4009;
const TOO_FAST = 4029;
const SERVER_ERROR = 1011;

const send = (socket, message) => {
  if (socket?.readyState === socket?.OPEN) socket?.send(JSON.stringify(message));
};

export function createLiveChat({ verifyToken, graceMs = 30_000, joinMs = 10_000 }) {
  // ponytail: rooms live in memory, so one server only and a restart forgets all but the first
  // reply. Keep them in Redis if the backend ever runs more than one instance.
  const rooms = new Map();
  // Ended chats, so a side that was away is told once and a slow join cannot reopen one.
  const ended = new Map();

  const openRoom = (id, savedReply) => {
    let room = rooms.get(id);
    if (!room) {
      const messages = savedReply ? [{ from: "owner", text: savedReply }] : [];
      // present: Rajeev is in. open: a visitor was connected while he was, so it is a chat.
      room = { visitor: null, owner: null, present: false, open: false, grace: {}, messages };
      rooms.set(id, room);
    }
    return room;
  };

  // Both sides always get the whole picture, so a page that reconnects needs nothing else.
  const publish = (room) => {
    const state = {
      type: "state",
      owner: room.present,
      visitor: Boolean(room.visitor),
      messages: room.messages,
    };
    send(room.visitor, state);
    send(room.owner, state);
  };

  const dropIfEmpty = (id, room) => {
    if (!room.visitor && !room.owner && !room.present && rooms.get(id) === room) rooms.delete(id);
  };

  const add = (room, from, text) => {
    room.messages = [...room.messages, { from, text }].slice(-MAX_KEPT);
    publish(room);
  };

  const stopGrace = (room, role) => clearTimeout(room.grace[role]);

  // An owner whose reply is still being emailed hears the result before the connection closes.
  const finish = (socket) => {
    if (socket.mail) socket.mail.then(() => socket.close(1000));
    else socket.close(1000);
  };

  // The chat is over for both. `leaver` left on purpose, so does not need telling later.
  const end = (id, room, by, leaver) => {
    const sockets = { visitor: room.visitor, owner: room.owner };
    const record = { by, missed: new Set() };
    for (const [role, socket] of Object.entries(sockets)) {
      stopGrace(room, role);
      room[role] = null; // detached first, so their close events change nothing
      if (socket && socket.readyState === socket.OPEN) {
        send(socket, { type: "ended", by });
        finish(socket);
      } else if (role !== leaver) record.missed.add(role);
    }
    if (rooms.get(id) === room) rooms.delete(id);
    ended.set(id, record);
    setTimeout(() => ended.get(id) === record && ended.delete(id), REMEMBER_END_MS).unref();
  };

  const ownerGone = (id, room) => {
    stopGrace(room, "owner");
    room.present = false;
    publish(room);
    dropIfEmpty(id, room);
  };

  // A seat is taken: stop its waiting period, and see whether this makes it a chat.
  const sit = (socket, role, id, room, handoff) => {
    room[role]?.close(REPLACED);
    room[role] = socket;
    stopGrace(room, role);
    if (role === "owner") room.present = true;
    if (room.present && room.visitor) room.open = true;
    socket.member = { role, id, room, handoff };
  };

  // True when this join must only be told that the chat ended.
  const toldEnd = (socket, role, id, before) => {
    const record = ended.get(id);
    if (!record || (record === before && !record.missed.has(role))) return false;
    record.missed.delete(role);
    send(socket, { type: "ended", by: record.by });
    socket.close(1000);
    return true;
  };

  async function join(socket, message) {
    const { role, id } = message;
    const before = ended.get(id);
    if (role === "visitor") {
      const handoff = await findForVisitor(id, message.token);
      if (!handoff) return socket.close(NOT_FOUND);
      if (socket.readyState !== socket.OPEN || toldEnd(socket, role, id, before)) return;
      const room = openRoom(id, handoff.reply);
      sit(socket, role, id, room, handoff);
      return publish(room);
    }
    if (role !== "owner") return socket.close(BAD_REQUEST);

    const login = await checkOwner(message.idToken, verifyToken);
    if (login.status) {
      audit("join", id, `refused (${login.reason})`);
      return socket.close(login.status === 401 ? SIGN_IN_AGAIN : CANNOT_REPLY);
    }
    const handoff = await findForOwner(id, message.key);
    if (!handoff) {
      audit("join", id, "refused (link not valid)");
      return socket.close(NOT_FOUND);
    }
    if (socket.readyState !== socket.OPEN || toldEnd(socket, role, id, before)) return;
    const room = openRoom(id, handoff.reply);
    sit(socket, role, id, room, handoff);
    // The connection lasts no longer than the login; the page reconnects with a fresh one.
    if (login.claims.exp) {
      const left = login.claims.exp * 1000 - Date.now();
      socket.expiry = setTimeout(() => socket.close(SIGN_IN_AGAIN), Math.max(left, 0));
    }
    audit("join", id, "joined");
    const { name, email, question } = handoff;
    send(socket, { type: "question", name, email, question });
    publish(room);
  }

  const refuse = (socket, error) => send(socket, { type: "error", error });

  async function ownerMessage(socket, text) {
    const { id, room, handoff } = socket.member;
    // NX in Redis: only the very first reply wins, and only that one is emailed.
    const saving = saveReply(id, text);
    // The email is not awaited here: a slow one must not hold up the next message.
    const mailing = saving.then(
      (first) => first && emailReply(socket, id, { ...handoff, reply: text }),
      () => {}, // a failed save is reported below
    );
    socket.mail = Promise.all([socket.mail, mailing]);
    const first = await saving;
    // In an open chat the visitor may be briefly away and still gets the message on return.
    if (!first && !room.visitor && !room.open) {
      return refuse(socket, "The visitor is not here. Your first reply was already saved.");
    }
    add(room, "owner", text);
  }

  async function emailReply(socket, id, mail) {
    const ok = await sendReplyEmail(mail).then(
      () => true,
      (error) => {
        console.error(error.message);
        return false;
      },
    );
    audit("reply", id, ok ? "sent" : "saved, email failed");
    send(socket, { type: "emailed", ok });
  }

  async function handle(socket, message) {
    if (!socket.member) return join(socket, message);
    const { role, room } = socket.member;
    if (room[role] !== socket) return; // replaced by a newer tab, or the chat ended
    if (message.type === "leave") return leaveNow(socket); // sent while the join was being checked
    const text = typeof message.text === "string" ? message.text.trim() : "";
    if (message.type !== "message" || !text || text.length > MAX_TEXT) {
      return refuse(socket, `Please enter a message (up to ${MAX_TEXT} characters).`);
    }
    if (role === "owner") return ownerMessage(socket, text);
    if (!room.present) return refuse(socket, "Rajeev is not in the chat.");
    add(room, "visitor", text);
  }

  // Leave button, or the page was closed, refreshed or left.
  function leaveNow(socket) {
    const { role, id, room } = socket.member;
    if (room[role] !== socket) return;
    if (room.open) return end(id, room, role, role);
    room[role] = null;
    if (role === "owner") ownerGone(id, room);
    else {
      publish(room);
      dropIfEmpty(id, room);
    }
    finish(socket);
  }

  function closed(socket, code) {
    clearTimeout(socket.joinTimer);
    clearTimeout(socket.expiry);
    if (!socket.member) return;
    if (code === GOING_AWAY) return leaveNow(socket);
    const { role, id, room } = socket.member;
    if (room[role] !== socket) return;
    room[role] = null;
    // A short drop (phone network, expired login) gets time to come back. A waiting visitor
    // who is not in a chat yet has nothing to hold on to.
    if (role === "owner" || room.open) {
      room.grace[role] = setTimeout(
        () => (room.open ? end(id, room, role) : ownerGone(id, room)),
        graceMs,
      );
    }
    publish(room);
    dropIfEmpty(id, room);
  }

  return (socket) => {
    let count = 0;
    let since = Date.now();
    let queue = Promise.resolve(); // one message at a time, so replies keep their order
    socket.joinTimer = setTimeout(() => !socket.member && socket.close(BAD_REQUEST), joinMs);
    socket.on("error", () => {}); // e.g. data over the size limit; ws closes the connection
    socket.on("close", (code) => closed(socket, code));
    socket.on("message", (data) => {
      if (Date.now() - since > 60_000) [count, since] = [0, Date.now()];
      if (++count > PER_MINUTE) return socket.close(TOO_FAST);
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return socket.close(BAD_REQUEST);
      }
      if (!message || typeof message !== "object") return socket.close(BAD_REQUEST);
      // Ahead of the queue: a close or a slow save must not make Leave get lost.
      if (socket.member && message.type === "leave") return leaveNow(socket);
      queue = queue
        .then(() => socket.readyState === socket.OPEN && handle(socket, message))
        .catch((error) => {
          console.error(error.message);
          if (socket.member) refuse(socket, "Something went wrong. Please try again.");
          else socket.close(SERVER_ERROR);
        });
    });
  };
}

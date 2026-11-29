import { saveReply } from "../models/handoff.js";
import { sendReplyEmail } from "../services/email.js";
import { checkOwner, audit } from "../middleware/owner.js";
import { findForVisitor, findForOwner } from "./handoff.js";

const MAX_TEXT = 2000;
const MAX_KEPT = 100;
const PER_MINUTE = 30;
const REMEMBER_END_MS = 10 * 60_000;
const GOING_AWAY = 1001;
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
  const rooms = new Map();
  const ended = new Map();

  const openRoom = (id, savedReply) => {
    let room = rooms.get(id);
    if (!room) {
      const messages = savedReply ? [{ from: "owner", text: savedReply }] : [];
      room = { visitor: null, owner: null, present: false, open: false, grace: {}, messages };
      rooms.set(id, room);
    }
    return room;
  };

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

  const finish = (socket) => {
    if (socket.mail) socket.mail.then(() => socket.close(1000));
    else socket.close(1000);
  };

  const end = (id, room, by, leaver) => {
    const sockets = { visitor: room.visitor, owner: room.owner };
    const record = { by, missed: new Set() };
    for (const [role, socket] of Object.entries(sockets)) {
      stopGrace(room, role);
      room[role] = null;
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

  const sit = (socket, role, id, room, handoff) => {
    room[role]?.close(REPLACED);
    room[role] = socket;
    stopGrace(room, role);
    if (role === "owner") room.present = true;
    if (room.present && room.visitor) room.open = true;
    socket.member = { role, id, room, handoff };
  };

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
    const saving = saveReply(id, text);
    const mailing = saving.then(
      (first) => first && emailReply(socket, id, { ...handoff, reply: text }),
      () => {},
    );
    socket.mail = Promise.all([socket.mail, mailing]);
    const first = await saving;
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
    if (room[role] !== socket) return;
    if (message.type === "leave") return leaveNow(socket);
    const text = typeof message.text === "string" ? message.text.trim() : "";
    if (message.type !== "message" || !text || text.length > MAX_TEXT) {
      return refuse(socket, `Please enter a message (up to ${MAX_TEXT} characters).`);
    }
    if (role === "owner") return ownerMessage(socket, text);
    if (!room.present) return refuse(socket, "Rajeev is not in the chat.");
    add(room, "visitor", text);
  }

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
    let queue = Promise.resolve();
    socket.joinTimer = setTimeout(() => !socket.member && socket.close(BAD_REQUEST), joinMs);
    socket.on("error", () => {});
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
      clearTimeout(socket.joinTimer);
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

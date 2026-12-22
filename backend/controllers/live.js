import { KEEP_SECONDS, saveReply, saveChat, deleteChat, deleteHandoff } from "../models/handoff.js";
import { sendReplyEmail } from "../services/email.js";
import { checkOwner, audit } from "../middleware/owner.js";
import { findForVisitor, findForOwner } from "./handoff.js";

const MAX_TEXT = 2000;
const MAX_KEPT = 100;
const PER_MINUTE = 30;
const REMEMBER_END_MS = 10 * 60_000;
const BAD_REQUEST = 4000;
const SIGN_IN_AGAIN = 4001;
const CANNOT_REPLY = 4003;
const NOT_FOUND = 4004;
const REPLACED = 4009;
const TOO_FAST = 4029;
const SERVER_ERROR = 1011;
const ALREADY_SAVED = "The visitor is not here. Your first reply was already saved.";

const send = (socket, message) => {
  if (socket?.readyState === socket?.OPEN) socket?.send(JSON.stringify(message));
};

const logError = (error) => console.error(error.message);

const questionMessage = ({ name, email, question, more = [] }) => ({
  type: "question",
  name,
  email,
  question,
  more,
});

const write = (room, job) => {
  const done = room.writes.then(job);
  room.writes = done.catch(() => {});
  return done;
};

export function createLiveChat({ verifyToken, graceMs = 30_000, joinMs = 10_000 }) {
  const rooms = new Map();
  const ended = new Map();
  const replied = new Set();

  const openRoom = (id, { reply, chat }) => {
    if (rooms.has(id)) return rooms.get(id);
    const restored = ended.has(id) ? null : chat;
    const room = {
      visitor: null,
      owner: null,
      present: Boolean(restored),
      open: Boolean(restored),
      away: false,
      grace: {},
      writes: Promise.resolve(),
      messages: reply ? [{ from: "owner", text: reply }] : [],
      unseen: [],
      answered: false,
      ...restored,
    };
    rooms.set(id, room);
    if (restored) {
      wait(id, room, "visitor");
      wait(id, room, "owner");
    }
    return room;
  };

  const isOpen = (id, room) => room.open && rooms.get(id) === room;

  const keep = (id, room) => {
    if (!isOpen(id, room)) return;
    const { messages, unseen, answered, handoff } = room;
    write(room, () => saveChat(id, { messages, unseen, answered }, handoff.expiresAt)).catch(logError);
  };

  const claimReply = (id) => {
    replied.add(id);
    setTimeout(() => replied.delete(id), KEEP_SECONDS * 1000).unref();
  };

  const settleReplied = (id) => {
    const room = rooms.get(id);
    if (!room?.open) return deleteHandoff(id).catch(logError);
    room.answered = true;
    keep(id, room);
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
    if (!room.visitor && !room.owner && !room.present && !room.away && rooms.get(id) === room) {
      rooms.delete(id);
    }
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

  const closeBooks = (id, room) => {
    const text = room.unseen.join("\n\n");
    if (!text) {
      write(room, () => (room.answered ? deleteHandoff(id) : deleteChat(id))).catch(logError);
      return;
    }
    const { owner, handoff } = room;
    write(room, () => deleteChat(id)).catch(logError);
    claimReply(id);
    const mailing = write(room, () => saveReply(id, text, handoff.expiresAt))
      .catch(logError)
      .then(() => emailReply(owner, id, { ...handoff, reply: text }));
    if (owner) owner.mail = Promise.all([owner.mail, mailing]);
  };

  const end = (id, room, by, leaver) => {
    const sockets = { visitor: room.visitor, owner: room.owner };
    closeBooks(id, room);
    const record = { by, missed: new Set(), cleared: room.writes };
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

  const expire = (id, room, role) => {
    if (room.open) return end(id, room, role);
    if (role === "owner") return ownerGone(id, room);
    room.away = false;
    dropIfEmpty(id, room);
  };

  const wait = (id, room, role) => {
    if (role === "visitor") room.away = true;
    room.grace[role] = setTimeout(() => expire(id, room, role), graceMs).unref();
  };

  const sit = (socket, role, id, room, handoff) => {
    room[role]?.close(REPLACED);
    room[role] = socket;
    stopGrace(room, role);
    room.handoff = handoff;
    if (role === "owner") room.present = true;
    else room.away = false;
    const returned = role === "visitor" && room.unseen.length > 0;
    if (returned) room.unseen = [];
    const opening = !room.open && room.present && Boolean(room.visitor || room.away);
    if (opening) room.open = true;
    if (opening || returned) keep(id, room);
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
      await ended.get(id)?.cleared;
      const handoff = await findForVisitor(id, message.token);
      if (!handoff) return socket.close(NOT_FOUND);
      if (socket.readyState !== socket.OPEN || toldEnd(socket, role, id, before)) return;
      const room = openRoom(id, handoff);
      sit(socket, role, id, room, handoff);
      return publish(room);
    }
    if (role !== "owner") return socket.close(BAD_REQUEST);

    const login = await checkOwner(message.idToken, verifyToken);
    if (login.status) {
      audit("join", id, `refused (${login.reason})`);
      return socket.close(login.status === 401 ? SIGN_IN_AGAIN : CANNOT_REPLY);
    }
    await ended.get(id)?.cleared;
    const handoff = await findForOwner(id, message.key);
    if (!handoff) {
      audit("join", id, "refused (link not valid)");
      return socket.close(NOT_FOUND);
    }
    if (socket.readyState !== socket.OPEN || toldEnd(socket, role, id, before)) return;
    const room = openRoom(id, handoff);
    sit(socket, role, id, room, handoff);
    if (login.claims.exp) {
      const left = login.claims.exp * 1000 - Date.now();
      socket.expiry = setTimeout(() => socket.close(SIGN_IN_AGAIN), Math.max(left, 0));
    }
    audit("join", id, "joined");
    send(socket, questionMessage(handoff));
    publish(room);
  }

  const refuse = (socket, error) => send(socket, { type: "error", error });

  const liveReply = (id, room, text) => {
    room.answered = true;
    if (!room.visitor || room.visitor.readyState !== room.visitor.OPEN) {
      room.unseen = [...room.unseen, text];
    }
    add(room, "owner", text);
    keep(id, room);
  };

  async function ownerMessage(socket, text) {
    const { id, room } = socket.member;
    const { handoff } = room;
    if (room.open) return liveReply(id, room, text);
    if (replied.has(id)) return refuse(socket, ALREADY_SAVED);
    claimReply(id);
    const saving = write(room, () => saveReply(id, text, handoff.expiresAt));
    const mailing = saving.then(
      (first) => first && emailReply(socket, id, { ...handoff, reply: text }),
      () => replied.delete(id),
    );
    socket.mail = Promise.all([socket.mail, mailing]);
    if (await saving) {
      add(room, "owner", text);
      return keep(id, room);
    }
    if (isOpen(id, room)) return liveReply(id, room, text);
    refuse(socket, ALREADY_SAVED);
  }

  async function emailReply(socket, id, mail) {
    const ok = await sendReplyEmail(mail).then(
      () => true,
      (error) => {
        logError(error);
        return false;
      },
    );
    audit("reply", id, ok ? "sent" : "saved, email failed");
    send(socket, { type: "emailed", ok });
    if (ok) settleReplied(id);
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
    keep(socket.member.id, room);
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

  function closed(socket) {
    clearTimeout(socket.joinTimer);
    clearTimeout(socket.expiry);
    if (!socket.member) return;
    const { role, id, room } = socket.member;
    if (room[role] !== socket) return;
    room[role] = null;
    wait(id, room, role);
    publish(room);
  }

  const connection = (socket) => {
    let count = 0;
    let since = Date.now();
    let queue = Promise.resolve();
    socket.joinTimer = setTimeout(() => !socket.member && socket.close(BAD_REQUEST), joinMs);
    socket.on("error", () => {});
    socket.on("close", () => closed(socket));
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

  connection.updateHandoff = (id, handoff) => {
    const room = rooms.get(id);
    if (!room) return;
    room.handoff = handoff;
    send(room.owner, questionMessage(handoff));
  };

  return connection;
}

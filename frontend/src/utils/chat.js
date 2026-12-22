const MARKER = "[[HANDOFF]]";
const OFFER = /leave your name and email/i;

export const needsHandoff = (message) =>
  message.role === "assistant" &&
  message.status === "done" &&
  !message.added &&
  (message.content.includes(MARKER) || OFFER.test(message.content));

export const openHandoff = (messages) =>
  messages.findLast(({ handoff }) => handoff && !handoff.ended && !handoff.reply)?.handoff;

export const markAdded = (messages, at) =>
  messages.map((message, index) => (index === at ? { ...message, added: true } : message));

export const isWaiting = ({ handoff }) =>
  Boolean(handoff) && !handoff.reply && !handoff.ended && !handoff.expired;

export const leaveChat = (handoff) => ({ ...handoff, live: false, ended: true });

export const stopListening = (handoff) => ({ ...handoff, live: false, expired: true });

export const linkGone = (handoff) =>
  handoff.live || handoff.ownerSpoke ? leaveChat(handoff) : stopListening(handoff);

export const expireWaiting = (handoff) => (handoff.live ? handoff : stopListening(handoff));

const ownerEnded = (handoff) =>
  handoff.ownerSpoke ? leaveChat(handoff) : { ...handoff, live: false };

export const visitorStep = (handoff, message) => {
  if (!isWaiting({ handoff })) return handoff;
  if (message.type === "ended") {
    return message.by === "visitor" ? leaveChat(handoff) : ownerEnded(handoff);
  }
  if (message.type !== "state") return handoff;
  const first = message.messages.find((entry) => entry.from === "owner");
  if (message.owner) {
    return { ...handoff, live: true, ownerSpoke: handoff.ownerSpoke || Boolean(first) };
  }
  if (handoff.live && (handoff.ownerSpoke || !first)) return ownerEnded(handoff);
  return first ? { ...handoff, live: false, reply: first.text } : handoff;
};

export const updateHandoff = (messages, id, change) => {
  let changed = false;
  const next = messages.map((message) => {
    if (message.handoff?.id !== id) return message;
    const handoff = change(message.handoff);
    if (handoff === message.handoff) return message;
    changed = true;
    return { ...message, handoff };
  });
  return changed ? next : messages;
};

export const addHandoff = (messages, at, handoff) =>
  messages.map((message, index) => {
    if (index === at) return { ...message, handoff };
    return isWaiting(message) ? { ...message, handoff: stopListening(message.handoff) } : message;
  });

export const visibleText = (raw) => {
  let text = raw.replaceAll(MARKER, "").replaceAll("**", "");
  for (let length = MARKER.length - 1; length > 0; length -= 1) {
    if (text.endsWith(MARKER.slice(0, length))) {
      text = text.slice(0, -length);
      break;
    }
  }
  return text.trim();
};

const HISTORY_MAX = { user: 500, assistant: 800 };

export const toRequestMessages = (messages) =>
  messages
    .map(({ role, content }) => ({ role, content: visibleText(content) }))
    .filter((message) => message.content)
    .slice(-8)
    .map(({ role, content }, index, list) => ({
      role,
      content: index === list.length - 1 ? content : content.slice(0, HISTORY_MAX[role]),
    }));

export const restoreMessages = (saved) => {
  let list;
  try {
    list = JSON.parse(saved);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (m) =>
        (m?.role === "user" || m?.role === "assistant") &&
        typeof m.content === "string" &&
        (m.content || m.status === "pending" || m.status === "interrupted"),
    )
    .map((m) => (m.status === "pending" ? { ...m, status: "interrupted" } : m));
};

export const readReply = async (response, onText) => {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    const piece = decoder.decode(value, { stream: true });
    if (piece) {
      text += piece;
      onText(text);
    }
  }
};

export const errorText = (status) => {
  if (status === 429) return "Too many messages. Please wait a minute and try again.";
  if (status) return "The assistant is unavailable right now. Please try again in a minute.";
  return "Couldn't reach the assistant. Check your connection and try again.";
};

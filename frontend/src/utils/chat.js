// Pure chat helpers (no browser or Vite globals), so `node --test` can run them.
const MARKER = "[[HANDOFF]]";

// Jeeva adds the marker when it could not answer, and the chat then offers to email the question.
export const needsHandoff = (message) =>
  message.role === "assistant" && message.status === "done" && message.content.includes(MARKER);

// A question sent to Rajeev is kept on the reply it was asked under, as `handoff`. It waits
// until it has a saved `reply`, its live chat `ended`, or the chat stopped listening (`expired`).
// `live`: Rajeev is chatting right now. `ownerSpoke`: he has written in it.
export const isWaiting = ({ handoff }) =>
  Boolean(handoff) && !handoff.reply && !handoff.ended && !handoff.expired;

// A visitor who leaves, or whose chat ran out while away, is done with that question.
export const leaveChat = (handoff) => ({ ...handoff, live: false, ended: true });

// The link expired, or another tab took over.
export const stopListening = (handoff) => ({ ...handoff, live: false, expired: true });

// The time limit for Rajeev to join. A live chat has none.
export const expireWaiting = (handoff) => (handoff.live ? handoff : stopListening(handoff));

// Rajeev ended it. If he never wrote anything, the visitor goes back to waiting.
const ownerEnded = (handoff) =>
  handoff.ownerSpoke ? leaveChat(handoff) : { ...handoff, live: false };

// What one message from the live chat means for the waiting question.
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
  // He is gone without an "ended", e.g. the server restarted.
  if (handoff.live && (handoff.ownerSpoke || !first)) return ownerEnded(handoff);
  // A saved reply that this chat never showed live.
  return first ? { ...handoff, live: false, reply: first.text } : handoff;
};

// Returns the same list when nothing changes.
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

// Only the newest question keeps a connection; older ones get their reply by email.
export const addHandoff = (messages, at, handoff) =>
  messages.map((message, index) => {
    if (index === at) return { ...message, handoff };
    return isWaiting(message) ? { ...message, handoff: stopListening(message.handoff) } : message;
  });

// Hides the handoff marker, including a half-arrived one at the end of a stream,
// and Markdown bold marks, which this plain-text chat would show as they are.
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

// The server cuts older messages to these lengths, so don't upload more than that.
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
      (m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content,
    )
    // A reply still "pending" was cut off by a refresh or page change.
    .map((m) => (m.status === "pending" ? { ...m, status: "interrupted" } : m))
    // A live chat does not survive a refresh or leaving the page.
    .map((m) => (m.handoff?.live ? { ...m, handoff: leaveChat(m.handoff) } : m));
};

// Calls onText with the whole reply so far. Rejects if the stream breaks.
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

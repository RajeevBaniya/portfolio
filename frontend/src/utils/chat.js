// Pure chat helpers (no browser or Vite globals), so `node --test` can run them.
const MARKER = "[[HANDOFF]]";

// Jeeva adds the marker when it could not answer, and the chat then offers to email the question.
export const needsHandoff = (message) =>
  message.role === "assistant" && message.status === "done" && message.content.includes(MARKER);

// 2000 is the contact form's message limit.
export const handoffMessage = (question) =>
  `A visitor asked Jeeva a question it could not answer:\n\n${question}`.slice(0, 2000).toWellFormed();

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
    .map((m) => (m.status === "pending" ? { ...m, status: "interrupted" } : m));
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

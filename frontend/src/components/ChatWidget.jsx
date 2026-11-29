import { useEffect, useRef, useState } from "react";
import { sendChat } from "../utils/api";
import {
  visibleText,
  toRequestMessages,
  restoreMessages,
  readReply,
  errorText,
  needsHandoff,
} from "../utils/chat";
import HandoffCard from "./HandoffCard";

const STORAGE_KEY = "jeeva-chat";
// Long enough for a sleeping free server to wake up.
const TIMEOUT_MS = 90_000;
const MODES = {
  chat: { label: "Ask a question", placeholder: "Ask about Rajeev...", max: 500 },
  jd: { label: "Match a job description", placeholder: "Paste the job description...", max: 6000 },
};
const loadMessages = () => {
  try {
    return restoreMessages(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
};

// The chat on the Contact page.
const ChatWidget = () => {
  const [mode, setMode] = useState("chat");
  const [messages, setMessages] = useState(loadMessages);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(null);
  const logRef = useRef(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Storage blocked: the chat still works, it just isn't kept after a refresh.
    }
  }, [messages]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, error]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const send = async (text, sendMode) => {
    const content = text.trim();
    if (!content || content.length > MODES[sendMode].max || busy) return;

    const history = [...messages, { role: "user", content }];
    const showReply = (reply, status) =>
      setMessages([...history, { role: "assistant", content: reply, status }]);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    requestRef.current = controller;
    setBusy(true);
    setError("");
    setDraft("");
    showReply("", "pending");

    let reply = "";
    let status;
    try {
      const response = await sendChat(sendMode, toRequestMessages(history), controller.signal);
      status = response.status;
      if (!response.ok) throw new Error("request failed");
      await readReply(response, (soFar) => {
        reply = soFar;
        showReply(soFar, "pending");
      });
      if (!reply) throw new Error("empty reply");
      showReply(reply, "done");
      // Job match is a single question; follow-ups go to normal chat.
      setMode("chat");
    } catch {
      if (reply) {
        showReply(reply, "interrupted");
      } else {
        // Nothing arrived: put the question back so it can be sent again.
        setMessages(messages);
        setDraft(content);
        setError(errorText(status));
      }
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  };

  const onSubmit = (event) => {
    event.preventDefault();
    send(draft, mode);
  };

  const onKeyDown = (event) => {
    // Enter sends a question; a job description needs its line breaks.
    if (mode !== "chat" || event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    send(draft, mode);
  };

  return (
    <div className="chat-box" aria-label="Chat with Jeeva" role="group">
      <div className="chat-head">
        <div className="chat-modes">
          {Object.entries(MODES).map(([key, { label }]) => (
            <button
              key={key}
              type="button"
              className={mode === key ? "chat-chip active" : "chat-chip"}
              aria-pressed={mode === key}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="chat-log" ref={logRef} role="log" aria-busy={busy}>
        {messages.length === 0 && (
          <p>Hi, I&apos;m Jeeva, Rajeev&apos;s AI assistant. What would you like to know?</p>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`chat-msg chat-msg-${message.role}`}>
            {message.role === "assistant" && <span className="chat-author">✦ Jeeva · AI assistant</span>}
            <p>
              {message.role === "user"
                ? message.content
                : visibleText(message.content) ||
                  (message.status === "pending"
                    ? "Thinking..."
                    : "I don't have that information. You can ask Rajeev through the contact form.")}
            </p>
            {message.status === "interrupted" && (
              <span className="chat-note">The reply was interrupted and is incomplete.</span>
            )}
          </div>
        ))}
        {/* Only under the latest reply, so old offers don't pile up. */}
        {messages.length > 1 && needsHandoff(messages.at(-1)) && (
          <HandoffCard
            key={messages.length}
            question={messages.at(-2).content}
            sent={messages.at(-1).sent}
            onSent={() =>
              setMessages((list) =>
                list.map((message, index) =>
                  index === list.length - 1 ? { ...message, sent: true } : message,
                ),
              )
            }
          />
        )}
        {error && (
          <p className="chat-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {draft.trim().length > MODES[mode].max && (
        <p className="chat-error">Please shorten this to {MODES[mode].max} characters.</p>
      )}

      <form className="chat-form" onSubmit={onSubmit}>
        <textarea
          className="form-input chat-input"
          aria-label={MODES[mode].placeholder}
          placeholder={MODES[mode].placeholder}
          maxLength={MODES[mode].max}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          readOnly={busy}
        />
        <button
          type="submit"
          className="form-btn chat-send"
          disabled={busy || !draft.trim() || draft.trim().length > MODES[mode].max}
        >
          {busy ? "..." : "Send"}
        </button>
      </form>
      <p className="chat-footnote">
        Jeeva is my AI assistant and answers based on what it knows about me.
      </p>
    </div>
  );
};

export default ChatWidget;

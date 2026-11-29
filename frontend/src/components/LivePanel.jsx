import { useEffect, useRef, useState } from "react";
import { showsSent } from "../utils/live";

// The person-to-person chat, used by the visitor and by the reply page.
// `me` is "visitor" or "owner". `closed` keeps the messages and removes the input.
const LivePanel = ({
  title,
  me,
  otherName,
  otherClass = "",
  sendLabel,
  messages,
  connected,
  closed = false,
  status,
  error,
  onSend,
  onLeave,
}) => {
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(null); // sent, not yet shown by the server
  const logRef = useRef(null);
  const text = draft.trim();
  const blocked = !connected || !text || Boolean(pending?.busy);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, status, error]);

  // The text stays in the box until the server shows it, so nothing typed is lost.
  useEffect(() => {
    if (!pending || !showsSent(pending.before, messages, me, pending.text)) return;
    setDraft((current) => (current.trim() === pending.text ? "" : current));
    setPending(null);
  }, [messages, me, pending]);

  // After a refusal or a drop, sending is allowed again.
  useEffect(() => {
    if (error || !connected) setPending((current) => current && { ...current, busy: false });
  }, [error, connected]);

  const submit = (event) => {
    event.preventDefault();
    if (blocked || !onSend(text)) return;
    setPending({ text, before: messages, busy: true });
  };

  const onKeyDown = (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    submit(event);
  };

  return (
    <div className="chat-box" aria-label={title} role="group">
      <div className="chat-head">
        <span className="chat-author">{title}</span>
        {!closed && (
          <button type="button" className="chat-chip" onClick={onLeave}>
            Leave chat
          </button>
        )}
      </div>

      <div className="chat-log" ref={logRef} role="log">
        {messages.map((message, index) =>
          message.from === me ? (
            <div key={index} className="chat-msg chat-msg-user">
              <p>{message.text}</p>
            </div>
          ) : (
            <div key={index} className={`chat-msg chat-msg-assistant ${otherClass}`}>
              {otherName}
              <p>{message.text}</p>
            </div>
          ),
        )}
      </div>

      {status && (
        <span className="chat-note" role="status">
          {status}
        </span>
      )}
      {error && (
        <p className="chat-error" role="alert">
          {error}
        </p>
      )}

      {!closed && (
        <form className="chat-form" onSubmit={submit}>
          <textarea
            className="form-input chat-input"
            aria-label="Your message"
            placeholder="Your message"
            maxLength={2000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <button type="submit" className="form-btn chat-send" disabled={blocked}>
            {sendLabel}
          </button>
        </form>
      )}
    </div>
  );
};

export default LivePanel;

import { useState } from "react";
import { createHandoff } from "../utils/api";

// How long the chat keeps looking for Rajeev's reply.
const WAIT_MS = 10 * 60_000;

// Offered under a reply Jeeva could not answer. Nothing is sent until the visitor presses Send.
const HandoffCard = ({ question, onSent }) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSending(true);
    setFailed(false);
    const { ok, data } = await createHandoff(name, email, question);
    setSending(false);
    if (ok) onSent({ id: data.id, token: data.token, until: Date.now() + WAIT_MS });
    else setFailed(true);
  };

  return (
    <div className="chat-msg chat-msg-assistant">
      <p>
        Want Rajeev to answer this? Your name, email and this question go to Rajeev and are kept for
        3 days.
      </p>
      <span className="chat-note">Please check your email address. The reply will be sent there.</span>
      <form className="chat-form chat-handoff" onSubmit={onSubmit}>
        <input
          type="text"
          className="form-input chat-field"
          aria-label="Your name"
          placeholder="Your name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <input
          type="email"
          className="form-input chat-field"
          aria-label="Your email address"
          placeholder="Your email"
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <button type="submit" className="form-btn chat-send" disabled={sending}>
          {sending ? "..." : "Send"}
        </button>
      </form>
      {failed && (
        <span className="chat-error" role="alert">
          Couldn&apos;t send it. Check your email address and try again.
        </span>
      )}
    </div>
  );
};

export default HandoffCard;

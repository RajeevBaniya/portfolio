import { useState } from "react";
import { createHandoff, addQuestion } from "../utils/api";

const WAIT_MS = 10 * 60_000;

const HandoffCard = ({ question, contact, addTo, onAdded, onSent }) => {
  const [name, setName] = useState(contact.name);
  const [email, setEmail] = useState(contact.email);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(Boolean(addTo));

  const add = async () => {
    setSending(true);
    const added = await addQuestion(addTo.id, addTo.token, question);
    setSending(false);
    if (added) onAdded();
    else setAdding(false);
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSending(true);
    setFailed(false);
    const { ok, data } = await createHandoff(name, email, question);
    setSending(false);
    if (ok) onSent({ id: data.id, token: data.token, until: Date.now() + WAIT_MS }, { name, email });
    else setFailed(true);
  };

  if (adding) {
    return (
      <div className="chat-msg chat-msg-assistant">
        <p>Want Rajeev to answer this too? It will be added to your earlier message.</p>
        <button type="button" className="form-btn chat-send" onClick={add} disabled={sending}>
          {sending ? "..." : "Add"}
        </button>
      </div>
    );
  }

  return (
    <div className="chat-msg chat-msg-assistant">
      <p>
        Want Rajeev to answer this? Your name, email and this question go to Rajeev.
      </p>
      <span className="chat-note">Please check your email address. The reply will be sent there.</span>
      <form className="chat-form chat-handoff" onSubmit={onSubmit}>
        <input
          type="text"
          className="form-input chat-field"
          aria-label="Your name"
          placeholder="Your name"
          pattern=".*\S.*"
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

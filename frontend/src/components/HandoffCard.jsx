import { useState } from "react";
import { sendEmail } from "../utils/api";
import { handoffMessage } from "../utils/chat";

// Offered under a reply Jeeva could not answer. Nothing is sent until the visitor presses Send.
const HandoffCard = ({ question, sent, onSent }) => {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  if (sent) {
    return (
      <div className="chat-msg chat-msg-assistant" role="status">
        <p>Your question has been sent to Rajeev.</p>
      </div>
    );
  }

  const onSubmit = async (event) => {
    event.preventDefault();
    setSending(true);
    setFailed(false);
    const { success } = await sendEmail("Visitor (asked Jeeva)", email, handoffMessage(question));
    setSending(false);
    if (success) onSent();
    else setFailed(true);
  };

  return (
    <div className="chat-msg chat-msg-assistant">
      <p>Want Rajeev to answer this? Leave your email and your question goes to Rajeev.</p>
      <form className="chat-form chat-handoff" onSubmit={onSubmit}>
        <input
          type="email"
          className="form-input chat-email"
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

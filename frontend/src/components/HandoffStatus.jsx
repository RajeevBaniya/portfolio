import RajeevName from "./RajeevName";

// What happened to a question sent to Rajeev: waiting, answered here, chatted, or coming by email.
const HandoffStatus = ({ handoff }) => {
  if (handoff.reply) {
    return (
      <div className="chat-msg chat-msg-assistant chat-msg-rajeev">
        <RajeevName />
        <p>{handoff.reply}</p>
      </div>
    );
  }

  if (handoff.ended) {
    return (
      <div className="chat-msg chat-msg-assistant" role="status">
        <p>Your chat with Rajeev ended.</p>
      </div>
    );
  }

  return (
    <div className="chat-msg chat-msg-assistant" role="status">
      <p>
        {handoff.expired
          ? "Your question is with Rajeev. The reply will come to your email."
          : "Sent to Rajeev. A reply within 10 minutes shows here, so keep this tab open. It is also sent to your email."}
      </p>
    </div>
  );
};

export default HandoffStatus;

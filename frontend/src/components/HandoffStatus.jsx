import RajeevName from "./RajeevName";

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
          ? "Rajeev is not available right now. They may reply to your email within 24 hours."
          : "Sent to Rajeev. Please wait here up to 10 minutes. If he doesn't reply by then, you'll get his reply by email within 24 hours. Any other questions meanwhile?"}
      </p>
    </div>
  );
};

export default HandoffStatus;

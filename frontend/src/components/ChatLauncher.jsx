import { useNavigate } from "react-router-dom";
import { HiSparkles } from "react-icons/hi2";

const ChatLauncher = () => {
  const navigate = useNavigate();

  const openChat = () => {
    navigate("/contact", { state: { view: "chat" } });
    window.scrollTo(0, 0);
  };

  return (
    <button
      type="button"
      className="chat-toggle"
      aria-label="Ask Jeeva"
      onClick={openChat}
    >
      <HiSparkles className="chat-spark" aria-hidden="true" />
      <span className="chat-tooltip" aria-hidden="true">
        Ask <strong>Jeeva</strong>
      </span>
    </button>
  );
};

export default ChatLauncher;

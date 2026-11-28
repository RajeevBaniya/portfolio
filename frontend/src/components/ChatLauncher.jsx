import { useNavigate } from "react-router-dom";
import { HiSparkles } from "react-icons/hi2";

// A button, not a link: holding a finger on it shows the label instead of the browser's link menu.
const ChatLauncher = () => {
  const navigate = useNavigate();

  const openChat = () => {
    navigate("/contact", { state: { view: "chat" } });
    // Start at the top, so the menu and page title are never scrolled out of view.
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

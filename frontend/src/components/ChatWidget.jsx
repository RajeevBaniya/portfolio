import { Fragment, useEffect, useRef, useState } from "react";
import { sendChat, API_URL } from "../utils/api";
import {
  visibleText,
  toRequestMessages,
  restoreMessages,
  readReply,
  errorText,
  needsHandoff,
  isWaiting,
  visitorStep,
  leaveChat,
  stopListening,
  linkGone,
  expireWaiting,
  updateHandoff,
  addHandoff,
  openHandoff,
  markAdded,
} from "../utils/chat";
import { liveUrl, openLive } from "../utils/live";
import LivePanel from "./LivePanel";
import RajeevName from "./RajeevName";
import HandoffCard from "./HandoffCard";
import HandoffStatus from "./HandoffStatus";

const STORAGE_KEY = "jeeva-chat";
const TIMEOUT_MS = 90_000;
const NO_LIVE_CHAT = { messages: [], connected: false, error: "" };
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

const ChatWidget = () => {
  const [mode, setMode] = useState("chat");
  const [messages, setMessages] = useState(loadMessages);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [contact, setContact] = useState({ name: "", email: "" });
  const requestRef = useRef(null);
  const logRef = useRef(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      return;
    }
  }, [messages]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, error]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const [chat, setChat] = useState(NO_LIVE_CHAT);
  const waiting = messages.findLast(isWaiting)?.handoff;
  const waitingId = waiting?.id;
  const waitingToken = waiting?.token;
  const live = Boolean(waiting?.live);
  const until = live ? undefined : waiting?.until;
  const socketRef = useRef(null);

  const changeHandoff = (id, step) => setMessages((list) => updateHandoff(list, id, step));

  useEffect(() => {
    if (!waitingId) return undefined;
    const change = (step) => setMessages((list) => updateHandoff(list, waitingId, step));
    setChat(NO_LIVE_CHAT);
    const socket = openLive({
      url: liveUrl(API_URL),
      join: () => ({ role: "visitor", id: waitingId, token: waitingToken }),
      onMessage: (message) => {
        if (message.type === "error") {
          return setChat((current) => ({ ...current, error: message.error }));
        }
        if (message.type === "state") {
          setChat((current) => ({ ...current, messages: message.messages, connected: true }));
        }
        change((handoff) => visitorStep(handoff, message));
      },
      onClose: (code) => {
        setChat((current) => ({ ...current, connected: false }));
        const final = code === 4004 || code === 4009;
        if (final) change(code === 4004 ? linkGone : stopListening);
        return !final;
      },
    });
    socketRef.current = socket;
    return () => socket.close();
  }, [waitingId, waitingToken]);

  useEffect(() => {
    if (!until) return undefined;
    const timer = setTimeout(() => {
      socketRef.current?.leave();
      setMessages((list) => updateHandoff(list, waitingId, expireWaiting));
    }, until - Date.now());
    return () => clearTimeout(timer);
  }, [waitingId, until]);

  const sendLive = (text) => {
    const sent = Boolean(socketRef.current?.send({ type: "message", text }));
    setChat((current) => ({
      ...current,
      error: sent ? "" : "Not connected. Please try again in a moment.",
    }));
    return sent;
  };

  const leaveLive = () => {
    socketRef.current?.leave();
    changeHandoff(waitingId, leaveChat);
  };

  const send = async (text, sendMode) => {
    const content = text.trim();
    if (!content || content.length > MODES[sendMode].max || busy) return;

    const history = [...messages, { role: "user", content }];
    const showReply = (reply, status) =>
      setMessages((list) => [
        ...list.slice(0, messages.length),
        history.at(-1),
        { role: "assistant", content: reply, status },
      ]);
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
      setMode("chat");
    } catch {
      if (reply) {
        showReply(reply, "interrupted");
      } else {
        setMessages((list) => list.slice(0, messages.length));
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
    if (mode !== "chat" || event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    send(draft, mode);
  };

  const jeeva = (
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
          <Fragment key={index}>
            <div className={`chat-msg chat-msg-${message.role}`}>
              {message.role === "assistant" && <span className="chat-author">✦ Jeeva · AI assistant</span>}
              <p>
                {message.role === "user"
                  ? message.content
                  : visibleText(message.content) ||
                    (message.status === "pending"
                      ? "Thinking..."
                      : message.status === "interrupted"
                        ? "The reply was interrupted. Please ask again."
                        : "I don't have that information. You can ask Rajeev through the contact form.")}
              </p>
              {message.status === "interrupted" && message.content && (
                <span className="chat-note">The reply was interrupted and is incomplete.</span>
              )}
            </div>
            {message.handoff && <HandoffStatus handoff={message.handoff} />}
            {message.added && (
              <div className="chat-msg chat-msg-assistant" role="status">
                <p>Added to your earlier message to Rajeev.</p>
              </div>
            )}
          </Fragment>
        ))}
        {messages.length > 1 && needsHandoff(messages.at(-1)) && !messages.at(-1).handoff && (
          <HandoffCard
            key={messages.length}
            question={messages.at(-2).content}
            contact={contact}
            addTo={openHandoff(messages)}
            onAdded={() => setMessages((list) => markAdded(list, list.length - 1))}
            onSent={(handoff, who) => {
              setContact(who);
              const at = messages.length - 1;
              setMessages((list) => addHandoff(list, at, handoff));
            }}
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

  return (
    <>
      {live && (
        <LivePanel
          title="Chat with Rajeev"
          me="visitor"
          otherName={<RajeevName />}
          otherClass="chat-msg-rajeev"
          sendLabel="Send"
          messages={chat.messages}
          connected={chat.connected}
          status={chat.connected ? "" : "Reconnecting..."}
          error={chat.error}
          onSend={sendLive}
          onLeave={leaveLive}
        />
      )}
      <div hidden={live}>{jeeva}</div>
    </>
  );
};

export default ChatWidget;

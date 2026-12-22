import { useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, signInWithGoogle } from "./firebase";
import { API_URL } from "../../utils/api";
import { liveUrl, openLive, ownerClosed, ownerEndText, emailText } from "../../utils/live";
import LivePanel from "../../components/LivePanel";

const START = {
  details: null,
  messages: [],
  visitor: false,
  connected: false,
  error: "",
  problem: "",
  endedBy: "",
  emailed: null,
};

const statusText = ({ connected, visitor, messages }) => {
  if (!connected) return "Reconnecting...";
  if (visitor) return "The visitor is here.";
  return messages.some((message) => message.from === "owner")
    ? "The visitor is not here."
    : "The visitor is not here. You can send one reply; it will be emailed to them.";
};

const Reply = () => {
  const { id } = useParams();
  const key = useLocation().hash.slice(1);
  const [user, setUser] = useState(undefined);
  const [room, setRoom] = useState(START);
  const [signInError, setSignInError] = useState("");
  const socketRef = useRef(null);

  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : undefined), []);

  useEffect(() => {
    setRoom(START);
    if (!user) return undefined;
    let alive = true;
    const patch = (change) => alive && setRoom((current) => ({ ...current, ...change }));
    let triedFresh = false;
    let wantFresh = false;
    const socket = openLive({
      url: liveUrl(API_URL),
      join: async () => {
        const idToken = await user.getIdToken(wantFresh);
        wantFresh = false;
        return { role: "owner", id, key, idToken };
      },
      onMessage: (message) => {
        if (message.type === "question") {
          const { name, email, question, more = [] } = message;
          patch({ details: { name, email, questions: [question, ...more] } });
        } else if (message.type === "state") {
          triedFresh = false;
          patch({ messages: message.messages, visitor: message.visitor, connected: true, problem: "" });
        } else if (message.type === "emailed") {
          patch({ emailed: message.ok });
        } else if (message.type === "error") {
          patch({ error: message.error });
        } else if (message.type === "ended") {
          socket.leave();
          patch({ endedBy: message.by, connected: false });
        }
      },
      onClose: (code, error) => {
        const next = ownerClosed(code, { triedFresh, error });
        if (next.fresh) triedFresh = wantFresh = true;
        patch({ connected: false, problem: next.problem ?? "" });
        return Boolean(next.retry);
      },
    });
    socketRef.current = socket;
    return () => {
      alive = false;
      socket.close();
    };
  }, [user, id, key]);

  const onSignIn = async () => {
    setSignInError("");
    try {
      await signInWithGoogle();
    } catch (error) {
      setSignInError(`Couldn't sign in (${error.code ?? "unknown error"}). Try again.`);
    }
  };

  const onSend = (text) => {
    const sent = Boolean(socketRef.current?.send({ type: "message", text }));
    setRoom((current) => ({
      ...current,
      error: sent ? "" : "Not connected. Please try again in a moment.",
    }));
    return sent;
  };

  const onLeave = () => {
    socketRef.current?.leave();
    setRoom((current) => ({ ...current, endedBy: "left", connected: false }));
  };

  const { details, endedBy, problem, emailed } = room;
  const closed = Boolean(endedBy || problem);

  return (
    <section className="contact" data-page="contact">
      <header>
        <h2 className="h2 article-title">Reply</h2>
      </header>

      <section className="contact-form">
        {!auth && <p className="reply-text">Sign-in is not set up on this site yet.</p>}

        {auth && user === null && (
          <div className="form">
            <p className="reply-text">Sign in to see and answer this question.</p>
            <button type="button" className="form-btn" onClick={onSignIn}>
              Sign in with Google
            </button>
            {signInError && (
              <p className="reply-text" role="alert">
                {signInError}
              </p>
            )}
          </div>
        )}

        {user && !details && !closed && (
          <p className="reply-text" role="status">
            Opening... If the server is asleep, this can take a minute.
          </p>
        )}

        {user && details && (
          <>
            <h3 className="h3 form-title">{details.name}</h3>
            <p className="reply-text">{details.email}</p>
            {details.questions.map((text, index) => (
              <p key={index} className="reply-text">
                {details.questions.length > 1 && `${index + 1}. `}
                {text}
              </p>
            ))}
            <LivePanel
              key={id}
              title="Chat with the visitor"
              me="owner"
              otherName={<span className="chat-author">{details.name}</span>}
              sendLabel="Send reply"
              messages={room.messages}
              connected={room.connected}
              closed={closed}
              status={closed ? "" : statusText(room)}
              error={room.error}
              onSend={onSend}
              onLeave={onLeave}
            />
          </>
        )}

        {user && (
          <div className="form">
            {emailed !== null && (
              <p className="reply-text" role="status">
                {emailText(emailed, details?.email)}
              </p>
            )}
            {endedBy && (
              <p className="reply-text" role="status">
                {ownerEndText(endedBy, room.messages)}
              </p>
            )}
            {problem && (
              <p className="reply-text" role="alert">
                {problem}
              </p>
            )}
            {(!details || problem) && (
              <button type="button" className="form-btn" onClick={() => signOut(auth)}>
                Use another account
              </button>
            )}
          </div>
        )}
      </section>
    </section>
  );
};

export default Reply;

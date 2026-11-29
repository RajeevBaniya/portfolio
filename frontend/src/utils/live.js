// The live chat's connection and the reply page's rules.
// No browser or Vite globals are needed to load it, so `node --test` can run it.
const FIRST_DELAY_MS = 3_000;
const MAX_DELAY_MS = 30_000;
const LEAVE_WAIT_MS = 30_000; // longer than the server can take to email a reply
const OPEN = 1;

export const liveUrl = (apiUrl) => `${apiUrl.replace(/\/+$/, "").replace(/^http/, "ws")}/live`;

// One chat connection that reconnects by itself.
// join: returns (or resolves with) who is joining, asked again for every connection.
// onClose(code, joinError): return true to reconnect. code is "join" when join() failed.
export function openLive({
  url,
  join,
  onMessage,
  onClose,
  WebSocketImpl = globalThis.WebSocket,
  page = globalThis.document,
}) {
  let socket = null;
  let joined = false;
  let done = false;
  let leaving = false;
  let timer;
  let delay = FIRST_DELAY_MS;

  // Back on the tab: no need to sit out the delay.
  const wake = () => {
    if (page.visibilityState === "visible" && !socket) connect();
  };
  const stop = () => {
    done = true;
    clearTimeout(timer);
    page?.removeEventListener("visibilitychange", wake);
  };

  const connect = () => {
    clearTimeout(timer);
    const current = new WebSocketImpl(url);
    // Nothing is heard from a connection that was replaced or given up.
    const stale = () => done || current !== socket;
    let joinError;
    socket = current;
    joined = false;
    current.onopen = async () => {
      try {
        const who = await join();
        if (stale() || current.readyState !== OPEN) return;
        current.send(JSON.stringify({ type: "join", ...who }));
        joined = true;
      } catch (error) {
        joinError = error;
        current.close();
      }
    };
    current.onmessage = ({ data }) => {
      if (current !== socket) return;
      const message = JSON.parse(data);
      // After Leave, only the result of a reply email still matters.
      if (done && !(leaving && message.type === "emailed")) return;
      // Only a state proves the join worked, so only then does the delay start over.
      if (message.type === "state") delay = FIRST_DELAY_MS;
      onMessage(message);
    };
    current.onclose = ({ code }) => {
      if (stale()) return;
      socket = null;
      const retry = onClose(joinError ? "join" : code, joinError);
      if (done) return;
      if (!retry) return stop();
      timer = setTimeout(connect, delay);
      delay = Math.min(delay * 2, MAX_DELAY_MS);
    };
  };

  const send = (message) => {
    if (done || !joined || socket?.readyState !== OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };

  page?.addEventListener("visibilitychange", wake);
  connect();

  return {
    send,
    close() {
      if (done) return;
      stop();
      socket?.close();
    },
    // The server closes after "leave"; closing right behind it is only the fallback.
    leave() {
      if (done) return;
      const current = socket;
      const told = send({ type: "leave" });
      leaving = told;
      stop();
      if (told) setTimeout(() => current.close(), LEAVE_WAIT_MS);
      else current?.close();
    },
  };
}

const SIGN_IN = "Please sign in again.";
const OWNER_STOPS = {
  4000: "Something went wrong. Reload the page.",
  4003: "This account cannot reply.",
  4004: "This link is not valid or has expired.",
  4009: "This chat was opened in another tab.",
  4029: "Too many messages. Wait a minute, then reload the page.",
};

// What the reply page does when its connection closes. `fresh` asks for a renewed login token.
export const ownerClosed = (code, { triedFresh, error } = {}) => {
  if (code === 4001) return triedFresh ? { problem: SIGN_IN } : { retry: true, fresh: true };
  if (code === "join") {
    return error?.code === "auth/network-request-failed" ? { retry: true } : { problem: SIGN_IN };
  }
  return OWNER_STOPS[code] ? { problem: OWNER_STOPS[code] } : { retry: true };
};

// by: who ended it ("visitor" or "owner" from the server, "left" for this page's Leave button).
export const ownerEndText = (by, messages) => {
  const text =
    (by === "visitor" && "The visitor has left. The chat has ended.") ||
    (by === "left" && "You left the chat.") ||
    "The chat has ended.";
  return messages.some((message) => message.from === "owner")
    ? text
    : `${text} To send your one email reply, reload this page.`;
};

export const emailText = (ok, email) =>
  ok
    ? "Email sent. If the address is wrong, a bounce notice will arrive in your sending inbox."
    : `The email could not be sent. Email them yourself at ${email}.`;

export const countSent = (messages, from, text) =>
  messages.filter((message) => message.from === from && message.text === text).length;

const KEPT = 100; // the server keeps only this many messages

// Typed text is cleared only when the server's messages show it. Normally that is one more
// copy; in a full list an equal old copy may drop out, so the last message is checked too.
export const showsSent = (before, now, from, text) => {
  if (countSent(now, from, text) > countSent(before, from, text)) return true;
  const last = now.at(-1);
  return (
    now.length >= KEPT &&
    last.from === from &&
    last.text === text &&
    JSON.stringify(now) !== JSON.stringify(before)
  );
};

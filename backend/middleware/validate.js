const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

const clean = (value) => (typeof value === "string" ? value.trim() : "");
const fits = (value, max) => value.length > 0 && value.length <= max;

const HISTORY_MAX = { user: 500, assistant: 800 };

export function validateChat(req, res, next) {
  const mode = req.body?.mode;
  if (mode !== "chat" && mode !== "jd") {
    return res.status(400).json({ error: "Unknown chat mode." });
  }

  const window = Array.isArray(req.body.messages) ? req.body.messages.slice(-8) : [];
  const isMessage = (item) =>
    item !== null &&
    typeof item === "object" &&
    (item.role === "user" || item.role === "assistant") &&
    typeof item.content === "string";
  if (window.length === 0 || !window.every(isMessage) || window.at(-1).role !== "user") {
    return res.status(400).json({ error: "Invalid messages." });
  }

  const latest = clean(window.at(-1).content);
  const max = mode === "jd" ? 6000 : 500;
  if (!fits(latest, max)) {
    return res.status(400).json({ error: `Please enter a message (up to ${max} characters).` });
  }

  const history = window
    .slice(0, -1)
    .map(({ role, content }) => ({ role, content: clean(content).slice(0, HISTORY_MAX[role]).toWellFormed() }))
    .filter((message) => message.content);
  while (history[0]?.role === "assistant") history.shift();

  req.body = { mode, messages: [...history, { role: "user", content: latest.toWellFormed() }] };
  next();
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isHandoffId = (id) => typeof id === "string" && UUID_PATTERN.test(id);

export function validateHandoff(req, res, next) {
  req.body = { ...req.body, message: req.body?.question };
  validateContact(req, res, () => {
    const { name, email, message } = req.body;
    req.body = { name, email, question: message };
    next();
  });
}

export function validateQuestion(req, res, next) {
  const question = clean(req.body?.question);
  if (!fits(question, 2000)) {
    return res.status(400).json({ error: "Please enter a message (up to 2000 characters)." });
  }
  req.body = { token: typeof req.body.token === "string" ? req.body.token : "", question };
  next();
}

export function validateContact(req, res, next) {
  const name = clean(req.body?.name);
  const email = clean(req.body?.email);
  const message = clean(req.body?.message);

  if (!fits(name, 100) || /\p{Cc}/u.test(name)) {
    return res.status(400).json({ error: "Please enter your name (up to 100 characters)." });
  }
  if (!fits(email, 254) || !EMAIL_PATTERN.test(email) || /\p{Cc}/u.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (!fits(message, 2000)) {
    return res.status(400).json({ error: "Please enter a message (up to 2000 characters)." });
  }

  req.body = { name, email, message };
  next();
}

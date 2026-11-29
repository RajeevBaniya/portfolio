import express from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { verifyFirebaseToken } from "./middleware/owner.js";
import contactRoutes from "./routes/contact.js";
import chatRoutes from "./routes/chat.js";
import handoffRoutes from "./routes/handoff.js";
import { createLiveChat } from "./controllers/live.js";
import { attachWebSocket } from "./services/live-server.js";

// Tests pass their own verifyToken, because real Google logins cannot be made in a test.
export function createApp({ verifyToken = verifyFirebaseToken } = {}) {
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Render's proxy: rate-limit by the visitor's IP
  app.set("verifyToken", verifyToken);
  app.set("allowedOrigins", allowedOrigins);
  app.use(helmet({ contentSecurityPolicy: false })); // this API serves no pages

  app.get("/health", (req, res) => res.send("ok"));

  // cors() only hides the response from the browser, so refuse other websites outright.
  app.use((req, res, next) => {
    const { origin } = req.headers;
    if (origin && !allowedOrigins.includes(origin)) {
      return res.status(403).json({ error: "Origin not allowed." });
    }
    next();
  });
  app.use(cors({ origin: allowedOrigins }));

  // One limiter per route, so chat traffic cannot lock a visitor out of the contact form.
  const limiter = (limit = 10, options = {}) =>
    rateLimit({
      ...options,
      windowMs: 60_000,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Please wait a minute and try again." },
    });
  app.use("/contact", limiter(), express.json({ limit: "16kb" }), contactRoutes);
  // 64kb: up to 8 messages, one of which can be a 6000-character job description.
  app.use("/chat", limiter(), express.json({ limit: "64kb" }), chatRoutes);

  app.use("/handoff", limiter(), express.json({ limit: "16kb" }), handoffRoutes);

  app.use((req, res) => res.status(404).json({ error: "Not found." }));

  app.use((err, req, res, _next) => {
    // body-parser errors carry a 4xx status (bad JSON, body too large)
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err.message);
    res.status(status).json({ error: status === 500 ? "Something went wrong." : "Invalid request." });
  });

  return app;
}

// The website plus the live chat on the same port. `timings` lets tests use short waits.
export function startServer(app, port, timings) {
  const server = app.listen(port);
  const onConnection = createLiveChat({ verifyToken: app.get("verifyToken"), ...timings });
  attachWebSocket(server, { allowedOrigins: app.get("allowedOrigins"), onConnection });
  return server;
}

if (import.meta.main) {
  const port = process.env.PORT || 3001;
  startServer(createApp(), port).once("listening", () =>
    process.stdout.write(`Backend listening on port ${port}
`),
  );
}

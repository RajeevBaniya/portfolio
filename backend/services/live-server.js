import { WebSocketServer } from "ws";
import { ipKeyGenerator } from "express-rate-limit";

const PATH = "/live";
const MAX_BYTES = 16 * 1024;
const MAX_OPEN = 200;
const MAX_PER_IP = 10;
const PER_MINUTE = 30;
const PING_MS = 30_000;

export function attachWebSocket(server, { allowedOrigins, onConnection }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BYTES });
  let attempts = new Map();
  const open = new Map();
  const reset = setInterval(() => (attempts = new Map()), 60_000);

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});
    const ip = ipKeyGenerator(req.headers["x-forwarded-for"]?.split(",").at(-1).trim() || req.socket.remoteAddress || "");
    attempts.set(ip, (attempts.get(ip) ?? 0) + 1);
    const status =
      (req.url !== PATH && "404 Not Found") ||
      (!allowedOrigins.includes(req.headers.origin) && "403 Forbidden") ||
      ((attempts.get(ip) > PER_MINUTE || open.get(ip) >= MAX_PER_IP || wss.clients.size >= MAX_OPEN) &&
        "429 Too Many Requests");
    if (status) {
      return socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`, () => socket.destroy());
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      open.set(ip, (open.get(ip) ?? 0) + 1);
      ws.on("close", () => {
        if (open.get(ip) > 1) open.set(ip, open.get(ip) - 1);
        else open.delete(ip);
      });
      ws.alive = true;
      ws.on("pong", () => (ws.alive = true));
      onConnection(ws);
    });
  });

  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, PING_MS);

  server.on("close", () => {
    clearInterval(reset);
    clearInterval(ping);
  });
}

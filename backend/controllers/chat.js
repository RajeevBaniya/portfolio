import { searchAll } from "../models/knowledge.js";
import { buildMessages, buildSearchQueries } from "../services/prompt.js";
import { streamReply } from "../services/llm.js";

// Job matching needs more of the profile than a single question does.
const TOP_K = { chat: 5, jd: 10 };

export async function chat(req, res) {
  const { mode, messages } = req.body;
  const client = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) client.abort();
  });

  try {
    const chunks = await searchAll(
      buildSearchQueries(mode, messages),
      TOP_K[mode],
      AbortSignal.any([client.signal, AbortSignal.timeout(8_000)]),
    );
    // Without facts the model would claim not to know things, so fail instead.
    if (chunks.length === 0 || chunks.some((chunk) => !chunk.chunk_text)) throw new Error("Search returned no text");

    for await (const text of streamReply(buildMessages(mode, chunks, messages), { signal: client.signal })) {
      if (!res.headersSent) {
        res.set({
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
      }
      res.write(text); // ponytail: no backpressure handling; a reply is about 500 tokens
    }
    res.end();
  } catch (error) {
    if (client.signal.aborted) return;
    console.error(error.message.replace(/^(Pinecone \d+):.*$/s, "$1")); // drop Pinecone's response body
    // A broken connection tells the browser the reply is incomplete.
    if (res.headersSent) return res.destroy();
    res.status(503).json({ error: "The assistant is unavailable right now. Please try again in a minute." });
  }
}

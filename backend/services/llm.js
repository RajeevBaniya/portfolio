// Streams a reply from Groq, falling back to Gemini. Both use the OpenAI-style chat/completions API.
// Every error thrown here has fixed text: fetch errors can contain the API key, and bodies can contain messages.
const MAX_TOKENS = 1200; // room for the full introduction; Groq counts its reasoning here too
const TEMPERATURE = 0; // so visitors who ask the same thing get as close to the same reply as possible

const PROVIDERS = [
  {
    name: "groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    keyName: "GROQ_API_KEY",
    body: {
      model: "openai/gpt-oss-120b",
      temperature: TEMPERATURE,
      max_completion_tokens: MAX_TOKENS,
      reasoning_effort: "low",
      include_reasoning: false,
    },
  },
  {
    name: "gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keyName: "GEMINI_API_KEY",
    body: { model: "gemini-3.5-flash-lite", temperature: TEMPERATURE, max_tokens: MAX_TOKENS },
  },
];

function parseChunk(data) {
  let chunk;
  try {
    chunk = JSON.parse(data);
  } catch {
    throw new Error("bad stream data");
  }
  if (chunk?.error || chunk?.x_groq?.error) throw new Error("stream error");
  const choice = chunk?.choices?.[0];
  const content = choice?.delta?.content; // never delta.reasoning
  return { content: typeof content === "string" ? content : "", finish: choice?.finish_reason };
}

export async function* readSseText(body, name = "llm") {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (let done = false; !done; ) {
      const part = await reader.read().catch(() => {
        throw new Error("stream read failed");
      });
      done = part.done;
      buffer += done ? `${decoder.decode()}\n` : decoder.decode(part.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      // ponytail: one JSON object per data line (both providers do this); multi-line SSE data is not joined.
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        const { content, finish } = parseChunk(data);
        if (content) yield content;
        if (!finish) continue;
        if (finish === "length") console.error(`${name} reply was cut off at the output cap`);
        else if (finish !== "stop") throw new Error("unexpected finish reason");
        return;
      }
    }
    throw new Error("stream ended early");
  } finally {
    reader.cancel().catch(() => {});
  }
}

// One provider call. It fails after idleMs without new text, or totalMs overall.
async function* attempt(provider, messages, { signal, idleMs, totalMs }) {
  const key = process.env[provider.keyName];
  if (!key) throw new Error(`Missing environment variable: ${provider.keyName}`);

  const quiet = new AbortController();
  const total = AbortSignal.timeout(totalMs);
  let timer;
  const restartTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => quiet.abort(), idleMs);
  };
  restartTimer();
  try {
    const response = await fetch(provider.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...provider.body, messages, stream: true }),
      signal: AbortSignal.any([quiet.signal, total, ...(signal ? [signal] : [])]),
    }).catch(() => {
      throw new Error("request failed");
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(String(response.status));
    }
    for await (const text of readSseText(response.body, provider.name)) {
      restartTimer();
      yield text;
    }
  } catch (error) {
    const reason = quiet.signal.aborted || total.aborted ? "timed out" : error.message;
    throw new Error(`${provider.name} ${reason}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function* streamReply(messages, { signal, idleMs = 10_000, totalMs = 30_000 } = {}) {
  for (const provider of PROVIDERS) {
    signal?.throwIfAborted();
    let sent = false;
    try {
      for await (let text of attempt(provider, messages, { signal, idleMs, totalMs })) {
        if (!sent) text = text.trimStart();
        if (!text) continue;
        sent = true;
        yield text;
      }
      if (sent) return;
      throw new Error(`${provider.name} sent an empty reply`);
    } catch (error) {
      if (signal?.aborted) throw error;
      console.error(error.message);
      if (sent) throw error; // never splice two answers together
    }
  }
  throw new Error("All LLM providers failed");
}

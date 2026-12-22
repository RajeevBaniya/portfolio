export const KEEP_SECONDS = 24 * 60 * 60;
const expiry = () => Math.floor(Date.now() / 1000) + KEEP_SECONDS;

const requestFailed = () => {
  throw new Error("Redis request failed");
};

async function redis(...command) {
  const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = process.env;
  if (!UPSTASH_REDIS_REST_URL || !UPSTASH_REDIS_REST_TOKEN) {
    throw new Error("Missing environment variables: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN");
  }
  const response = await fetch(UPSTASH_REDIS_REST_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${UPSTASH_REDIS_REST_TOKEN}` },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(10_000),
  }).catch(requestFailed);
  if (!response.ok) throw new Error(`Redis ${response.status}`);
  const { result } = await response.json().catch(requestFailed);
  return result;
}

const keysOf = (id) => [`handoff:${id}`, `handoff:${id}:reply`, `handoff:${id}:chat`];

export const saveHandoff = (id, handoff) =>
  redis("SET", `handoff:${id}`, JSON.stringify({ ...handoff, expiresAt: expiry() }), "EX", KEEP_SECONDS);

export const findHandoff = async (id) => {
  const [saved, reply, chat] = await redis("MGET", ...keysOf(id));
  return saved && { ...JSON.parse(saved), reply, chat: chat ? JSON.parse(chat) : null };
};

export const addQuestion = async (id, question) => {
  const key = `handoff:${id}`;
  const saved = await redis("GET", key);
  if (!saved) return null;
  const handoff = JSON.parse(saved);
  const next = { ...handoff, more: [...(handoff.more ?? []), question] };
  // ponytail: read then write; two tabs adding in the same instant can lose one question
  const done = await redis("SET", key, JSON.stringify(next), "EXAT", handoff.expiresAt, "XX");
  return done === "OK" ? next : null;
};

export const saveReply = async (id, reply, expiresAt = expiry()) => {
  const key = `handoff:${id}:reply`;
  try {
    return (await redis("SET", key, reply, "EXAT", expiresAt, "NX")) === "OK";
  } catch (error) {
    if ((await redis("GET", key)) === reply) return true;
    throw error;
  }
};

export const saveChat = (id, chat, expiresAt = expiry()) =>
  redis("SET", `handoff:${id}:chat`, JSON.stringify(chat), "EXAT", expiresAt);

export const deleteChat = (id) => redis("DEL", `handoff:${id}:chat`);

export const deleteHandoff = (id) => redis("DEL", ...keysOf(id));

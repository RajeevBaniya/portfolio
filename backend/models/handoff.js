// Questions waiting for Rajeev, kept in Upstash Redis through its REST API.
const KEEP_SECONDS = 3 * 24 * 60 * 60;

// fetch errors can contain the token, so they are replaced with fixed text.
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

export const saveHandoff = (id, handoff) =>
  redis("SET", `handoff:${id}`, JSON.stringify(handoff), "EX", KEEP_SECONDS);

export const findHandoff = async (id) => {
  const [saved, reply] = await redis("MGET", `handoff:${id}`, `handoff:${id}:reply`);
  return saved && { ...JSON.parse(saved), reply };
};

// NX: Redis writes only if no reply exists, so of two first replies at once just one wins.
export const saveReply = async (id, reply) =>
  (await redis("SET", `handoff:${id}:reply`, reply, "EX", KEEP_SECONDS, "NX")) === "OK";

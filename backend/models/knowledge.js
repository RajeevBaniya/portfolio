// Pinecone index with integrated embedding: we send text, Pinecone creates the vectors.
const API_VERSION = "2026-07";
const NAMESPACE = "portfolio";
const BATCH_SIZE = 96; // Pinecone's limit for one text upsert

// fetch errors can contain the API key, so they are replaced with fixed text.
const requestFailed = () => {
  throw new Error("Pinecone request failed");
};

async function pinecone(action, body, { allow = [], signal } = {}) {
  const { PINECONE_API_KEY, PINECONE_INDEX_HOST } = process.env;
  const missing = ["PINECONE_API_KEY", "PINECONE_INDEX_HOST"].filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(", ")}`);

  const host = PINECONE_INDEX_HOST.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const response = await fetch(`https://${host}/namespaces/${NAMESPACE}/documents/${action}`, {
    method: "POST",
    headers: {
      "Api-Key": PINECONE_API_KEY,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Pinecone-Api-Version": API_VERSION,
    },
    body: JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(30_000),
  }).catch(requestFailed);

  if (!response.ok && !allow.includes(response.status)) {
    throw new Error(`Pinecone ${response.status}: ${await response.text().catch(() => "")}`);
  }
  return response;
}

// 404 means the namespace does not exist yet (first run).
export async function clearKnowledge() {
  await pinecone("delete", { delete_all: true }, { allow: [404] });
}

export async function saveKnowledge(records) {
  for (let start = 0; start < records.length; start += BATCH_SIZE) {
    await pinecone("upsert", { documents: records.slice(start, start + BATCH_SIZE) });
  }
}

export async function searchKnowledge(text, topK = 5, signal) {
  const body = {
    top_k: topK,
    score_by: [{ type: "embed", fields: ["chunk_text"], query: text }],
    include_fields: ["chunk_text", "title", "source"],
  };
  const response = await pinecone("search", body, { signal });
  const { matches } = await response.json().catch(requestFailed);
  return matches.map(({ _id, _score, ...fields }) => ({ id: _id, score: _score, ...fields }));
}

// The first search leads. The others can only add up to `extra` sections it did not find.
export async function searchAll(queries, topK, signal, extra = 3) {
  const [lead, ...others] = await Promise.all(queries.map((query) => searchKnowledge(query, topK, signal)));
  const found = new Set(lead.map((match) => match.id));
  return [...lead, ...others.flat().filter((match) => !found.has(match.id)).slice(0, extra)];
}

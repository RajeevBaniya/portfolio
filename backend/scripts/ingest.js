// Uploads backend/content/**/*.md to Pinecone. Run by hand: npm run ingest
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { chunkMarkdown } from "../services/chunk.js";
import { clearKnowledge, saveKnowledge } from "../models/knowledge.js";

const contentDir = fileURLToPath(new URL("../content/", import.meta.url));

try {
  const files = readdirSync(contentDir, { recursive: true })
    .filter((file) => file.endsWith(".md"))
    .sort();
  // Read and split everything first, so a bad file cannot leave the index half empty.
  const records = files.flatMap((file) =>
    chunkMarkdown(readFileSync(join(contentDir, file), "utf8"), file.replaceAll("\\", "/")),
  );
  if (records.length === 0) throw new Error("No content found; the index was not changed");

  await clearKnowledge();
  await saveKnowledge(records);
  console.log(`Uploaded ${records.length} sections from ${files.length} files.`);
} catch (error) {
  console.error(`Ingest failed: ${error.message}`);
  process.exitCode = 1;
}

// Message building. Pure: no network, no environment.
import { SHARED_RULES, MODE_RULES } from "./instructions.js";

// Breaks any <facts> or <job_description> tag. Replacing (not deleting) "<" means a tag cannot be rebuilt.
const defuse = (text) => text.replace(/<(?=\s*\/?\s*(?:facts|job_description))/gi, "‹");

export function buildSearchQueries(mode, messages) {
  if (mode === "jd") {
    return [`Skills, experience and projects relevant to this job: ${messages.at(-1).content}`.slice(0, 2000).toWellFormed()];
  }
  const asked = messages
    .filter((message) => message.role === "user")
    .slice(-2)
    .map((message) => message.content);
  // The latest question goes alone, so an earlier topic cannot crowd it out.
  // With the previous one added, follow-ups like "tell me more" stay on topic.
  return asked.length > 1 ? [asked[1], asked.join("\n")] : asked;
}

export function buildMessages(mode, chunks, messages, today = new Date().toISOString().slice(0, 10)) {
  const facts = chunks.map((chunk) => defuse(chunk.chunk_text)).join("\n---\n");
  const system = {
    role: "system",
    content: `${SHARED_RULES}\n\n${MODE_RULES[mode]}\n\nToday's date: ${today}\n<facts>\n${facts}\n</facts>`,
  };

  if (mode === "jd") {
    const jd = defuse(messages.at(-1).content);
    return [system, { role: "user", content: `<job_description>\n${jd}\n</job_description>` }];
  }

  const history = messages
    .map(({ role, content }) => ({
      role,
      content: defuse(role === "assistant" ? content.replaceAll("[[HANDOFF]]", "").trim() : content),
    }))
    .filter((message) => message.content);
  return [system, ...history];
}

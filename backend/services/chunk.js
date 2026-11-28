// One "##" section = one record. Only chunk_text is embedded, so it starts with the heading.
export function chunkMarkdown(markdown, source) {
  const [before, ...sections] = markdown
    .replace(/^﻿/, "")
    .replace(/\r\n/g, "\n")
    .split(/^## /m);

  if (before.trim()) throw new Error(`${source}: text outside a "##" section`);

  return sections.map((section, index) => {
    const [heading, ...lines] = section.trim().split("\n");
    const body = lines.join("\n").trim();
    if (!body) throw new Error(`${source}: section "${heading}" has no text`);

    return {
      _id: `${source}#${index + 1}`,
      title: heading.trim(),
      source,
      chunk_text: `${heading.trim()}\n${body}`,
    };
  });
}

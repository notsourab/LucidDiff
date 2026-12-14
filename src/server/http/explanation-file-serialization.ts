import MarkdownIt from "markdown-it";
import type { ExplanationFile } from "../../shared/explanation.js";

const markdown = new MarkdownIt("commonmark");

/** Project a local history into its shareable representation without mutating the snapshots. */
export function serializeExplanationFile(file: ExplanationFile): ExplanationFile {
  return {
    ...file,
    revisions: file.revisions.map((revision) => ({
      ...revision,
      issue: { ...revision.issue, body: withoutCodeBlocks(revision.issue.body) },
    })),
  };
}

function withoutCodeBlocks(body: string): string {
  const omitted: boolean[] = [];
  for (const { type, map, content } of markdown.parse(body, {})) {
    const rawCodeBlock = type === "html_block" && /^\s*<(?:pre|script|style)(?=[\s>])/i.test(content);
    if (!map || (type !== "fence" && type !== "code_block" && !rawCodeBlock)) continue;
    const [start, end] = map;
    for (let line = start; line < end; line++) omitted[line] = true;
  }
  if (omitted.length === 0) return body;

  // Keep a blank separator where each block was so surrounding paragraphs don't run together.
  return body.split(/\r\n?|\n/).flatMap((line, index) => {
    if (!omitted[index]) return [line];
    return omitted[index - 1] ? [] : [""];
  }).join("\n");
}

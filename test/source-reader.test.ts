import { expect, test } from "vitest";
import { highlight } from "../src/client/highlight.js";
import { analyze } from "../src/client/analyze.js";

test("keeps multiline source literal, including indentation, markup and UTF-16 positions", () => {
  const text = '/* hello\n   world */\nconst s = "🙂<script>"; log(s);\n';
  const { rows, semantic } = highlight("example.tsx", text);
  expect(semantic).toBe(true);
  expect(rows.map((row) => row.map((part) => part.text).join("")).join("\n")).toBe(text);
  expect(rows[2]?.find((part) => part.text === "log")).toMatchObject({
    symbol: true,
    character: text.split("\n")[2]!.indexOf("log"),
  });
  expect(rows[1]?.some((part) => part.symbol)).toBe(false);
});

test("colors Terraform and falls back to literal plain text for unknown or oversized files", () => {
  const tf = highlight("main.tf", 'resource "aws_instance" "worker" {}');
  expect(tf.rows[0]?.some((part) => part.classes.includes("keyword"))).toBe(true);
  for (const [file, source] of [
    ["file.xyz", "<img>"],
    ["file.js", "a".repeat(32001)],
  ] as const) {
    expect(highlight(file, source)).toMatchObject({
      language: "plain text",
      semantic: false,
      rows: [[{ text: source }]],
    });
  }
});

test.each(["js", "ts", "jsx", "tsx"])("resolves %s definitions inside the excerpt only", (ext) => {
  const uri = "file:///citation." + ext;
  const service = analyze("/citation." + ext, "const size = 42;\nuse(size);", "");
  try {
    const params = { textDocument: { uri }, position: { line: 1, character: 4 } };
    expect(service.hover(params)?.contents.value).toContain("size: 42");
    expect(service.definition(params)?.range.start).toEqual({ line: 0, character: 6 });
    expect(service.definition({ ...params, position: { line: 1, character: 0 } })).toBeNull();
  } finally {
    service.dispose();
  }
});

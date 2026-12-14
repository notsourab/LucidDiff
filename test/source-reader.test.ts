import { localSymbols } from "../src/client/local-symbols.js";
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

test.each([
  [
    "app.py",
    "python",
    "def fetch(user: str) -> str:\n    return user\nfetch('Sam')",
    "fetch",
    "def fetch(user: str) -> str",
  ],
  ["app.py", "python", "def fetch(user: str):\n    return user", "user", "Parameter · user: str"],
  ["infra/main.tf", "hcl", 'variable "region" {}\nregion = var.region', "region", "Input variable · var.region"],
  [
    "infra/main.hcl",
    "hcl",
    'resource "aws_instance" "worker" {}\nid = aws_instance.worker.id',
    "worker",
    "resource · aws_instance.worker",
  ],
  ["bin/update.sh", "bash", 'export NAME=world\necho "$NAME"', "$NAME", "Shell variable · NAME"],
  ["theme.css", "css", ":root { --ink: red; }\np { color: var(--ink) }", "--ink", "CSS · --ink"],
  ["app/Dockerfile", "dockerfile", "FROM node AS build\nFROM build", "build", "Build stage · build"],
  ["Dockerfile.dev", "dockerfile", "ARG PORT=80\nEXPOSE ${PORT}", "PORT", "Build variable · PORT"],
  ["query.cypher", "cypher", "MATCH (person:Person)\nRETURN person.name", "person", "Graph binding · person"],
])("links a highlighted %s symbol to its declaration (%s)", async (file, languageId, text, symbol, label) => {
  const { rows, language, semantic } = highlight(file, text);
  expect(language).toBe(languageId);
  expect(semantic).toBe(true);
  expect(rows.flat().some((p) => p.classes.includes("token"))).toBe(true);
  const line = rows.length - 1;
  const part = rows[line]!.findLast((p) => p.text === symbol && p.symbol);
  expect(part, JSON.stringify(rows[line])).toBeDefined();
  const uri = "file:///citation." + language;
  const service = await localSymbols({ uri, languageId, text, version: 1 });
  const params = { textDocument: { uri }, position: { line, character: part!.character } };
  if (file === "infra/main.tf") {
    const assignment = { ...params, position: { line, character: 0 } };
    expect(service.hover(assignment)?.contents.value).toEqual("Attribute · region");
    expect(service.definition(assignment)?.range.start.line).toBe(1);
  }
  expect(service.hover(params)?.contents.value).toBe(label);
  expect(service.definition(params)?.range.start.line).toBe(0);
});

test("detects PathwaysAI file variants and extensionless shell scripts", () => {
  expect(highlight("init.tftpl", "#!/bin/bash\n")).toMatchObject({ language: "bash", semantic: true });
  for (const [file, language] of [
    ["file.mjs", "javascript"],
    ["app.tsx", "tsx"],
    ["main.tftpl", "hcl"],
    ["script.bash", "bash"],
    ["file.tfvars", "hcl"],
    ["ci/build.Dockerfile", "dockerfile"],
    ["bin/tool", "bash"],
  ] as const) {
    expect(highlight(file, file === "bin/tool" ? "#!/bin/bash\n" : "")).toMatchObject({ language, semantic: true });
  }
});

test("Python respects separate function scopes and leaves missing imports unresolved", async () => {
  const uri = "file:///citation.py";
  const service = await localSymbols({
    uri,
    languageId: "python",
    version: 1,
    text: "def one():\n    count = 42\n    return count\ndef two(count: int):\n    return count\nunknown()",
  });
  const at = (line: number, character: number) => ({ textDocument: { uri }, position: { line, character } });
  expect(service.definition(at(2, 11))?.range.start.line).toBe(1);
  expect(service.definition(at(4, 11))?.range.start.line).toBe(3);
  expect(service.definition(at(5, 0))).toBeNull();
});

test("CSS provides property documentation without a declaration", async () => {
  const uri = "file:///citation.css";
  const service = await localSymbols({ uri, languageId: "css", version: 1, text: "a { color: red }" });
  const params = { textDocument: { uri }, position: { line: 0, character: 4 } };
  expect(service.hover(params)?.contents.value).toMatch(/color/);
  expect(service.definition(params)).toBeNull();
});

test("Dockerfile parser works without a Node Buffer global", async () => {
  const uri = "file:///citation.dockerfile";
  const original = globalThis.Buffer;
  try {
    const { dockerSymbols } = await import("../src/client/docker-symbols.js");
    const { TextDocument } = await import("vscode-languageserver-textdocument");
    const doc = TextDocument.create(uri, "dockerfile", 1, "FROM alpine AS base\nFROM base");
    Reflect.deleteProperty(globalThis, "Buffer");
    const lookup = dockerSymbols(doc);
    expect(lookup(doc.offsetAt({ line: 1, character: 5 }), { line: 1, character: 5 })?.start).toBe(15);
  } finally {
    globalThis.Buffer = original;
  }
});

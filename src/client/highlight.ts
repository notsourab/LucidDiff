import { refractor } from "refractor";
import cypher from "refractor/cypher";
import docker from "refractor/docker";
import hcl from "refractor/hcl";
import tsx from "refractor/tsx";
import type { RootContent } from "hast";

refractor.register(cypher);
refractor.register(docker);
refractor.register(hcl);
refractor.register(tsx);
const aliases: Record<string, string> = {
  tf: "hcl",
  tftpl: "hcl",
  zsh: "bash",
  bashrc: "bash",
  bash_profile: "bash",
  pyi: "python",
  pyw: "python",
  cyp: "cypher",
  tfvars: "hcl",
  mts: "typescript",
  cts: "typescript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  js: "javascript",
  sh: "bash",
  yml: "yaml",
  py: "python",
  rs: "rust",
  rb: "ruby",
  md: "markdown",
};
type Part = { text: string; classes: string; character: number; symbol: boolean };

export function highlight(file: string, text: string) {
  const name = file.split("/").pop()!.toLowerCase();
  let extension = name.split(".").pop()!;
  if (/^(dockerfile|containerfile)(\.|$)/.test(name) || extension === "containerfile") extension = "dockerfile";
  if ((!name.includes(".") || extension === "tftpl") && /^#![^\n]*\b(?:bash|sh|zsh)\b/.test(text)) extension = "bash";
  const language = Object.hasOwn(aliases, extension) ? aliases[extension]! : extension;
  const enabled = text.length <= 32000 && refractor.registered(language);
  const semantic =
    enabled &&
    (["python", "hcl", "bash", "css", "dockerfile", "cypher"].includes(language) ||
      (["typescript", "javascript", "tsx", "jsx"].includes(language) && /^[cm]?[jt]sx?$/.test(extension)));
  const identifier = ["css", "hcl", "dockerfile"].includes(language)
    ? /(--?[a-zA-Z_][\w-]*|[a-zA-Z_][\w-]*)/
    : /([\p{ID_Start}_$][\p{ID_Continue}$]*)/u;
  const rows: Part[][] = [[]];
  let character = 0;
  function add(value: string, classes: string) {
    const words =
      semantic &&
      !/\b(comment|punctuation|operator|regex)\b/.test(classes) &&
      (!/\bstring\b/.test(classes) || /\b(variable|interpolation)\b/.test(classes) || language === "dockerfile") &&
      (!/\bkeyword\b/.test(classes) || language === "dockerfile" || language === "hcl");
    value.split("\n").forEach((line, i) => {
      if (i) {
        rows.push([]);
        character = 0;
      }
      for (const part of words ? line.split(identifier) : [line]) {
        if (!part) continue;
        rows.at(-1)!.push({ text: part, classes, character, symbol: words && identifier.test(part) && part !== "$" });
        character += part.length;
      }
    });
  }
  function visit(node: RootContent, classes = "") {
    if (node.type === "text") add(node.value, classes);
    if (node.type === "element") {
      const names = node.properties.className;
      const next = Array.isArray(names) ? classes + " " + names.join(" ") : classes;
      for (const child of node.children) visit(child, next);
    }
  }
  if (enabled) {
    try {
      for (const node of refractor.highlight(text, language).children) visit(node);
    } catch {
      rows.length = 1;
      rows[0] = [];
      character = 0;
      add(text, "");
    }
  } else add(text, "");
  return { rows, language: enabled ? language : "plain text", extension, semantic };
}

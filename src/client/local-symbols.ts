import { TextDocument } from "vscode-languageserver-textdocument";
import type { Position, TextDocumentItem, TextDocumentPositionParams } from "vscode-languageserver-protocol/browser.js";

export type Info = { label: string; start?: number; length?: number };
export type Lookup = (offset: number, position: Position) => Info | undefined;

export async function localSymbols(item: TextDocumentItem) {
  const { uri, languageId, text, version } = item;
  const document = TextDocument.create(uri, languageId, version, text);
  let lookup: Lookup;
  switch (languageId) {
    case "python":
      lookup = (await import("./python-symbols.js")).pythonSymbols(text);
      break;
    case "css":
      lookup = (await import("./css-symbols.js")).cssSymbols(document);
      break;
    case "dockerfile":
      lookup = (await import("./docker-symbols.js")).dockerSymbols(document);
      break;
    default:
      lookup = declarations(languageId, text);
  }
  let last: { offset: number; info: Info | undefined } | undefined;
  function inspect({ position }: TextDocumentPositionParams) {
    const offset = document.offsetAt(position);
    if (last?.offset !== offset) last = { offset, info: lookup(offset, position) };
    return last.info;
  }
  return {
    dispose() {},
    hover(params: TextDocumentPositionParams) {
      const info = inspect(params);
      return info ? { contents: { language: languageId, value: info.label } } : null;
    },
    definition(params: TextDocumentPositionParams) {
      const info = inspect(params);
      if (info?.start === undefined) return null;
      return {
        uri,
        range: { start: document.positionAt(info.start), end: document.positionAt(info.start + (info.length ?? 0)) },
      };
    },
  };
}

// Index only declarations visible in this excerpt. Never run shell code or evaluate infrastructure.
function declarations(language: string, text: string): Lookup {
  const entries = new Map<string, Info[]>();
  function index(pattern: RegExp, kind: string, prefix = "") {
    for (const match of text.matchAll(pattern)) {
      const name = match[1]!;
      const key = prefix + name;
      const start = match.index + match[0].lastIndexOf(name);
      const list = entries.get(key) ?? [];
      list.push({ label: kind + " · " + key, start, length: name.length });
      entries.set(key, list);
    }
  }
  if (language === "bash") {
    index(/^[ \t]*(?:(?:export|local|readonly|declare)\s+)?([a-zA-Z_]\w*)\+?=/gm, "Shell variable");
    index(/^[ \t]*(?:function\s+)?([\w-]+)\s*\(\)/gm, "Shell function");
    index(/^[ \t]*function\s+([\w-]+)\s*\{/gm, "Shell function");
  } else if (language === "hcl") {
    index(/^[ \t]*variable\s+"([\w-]+)"/gm, "Input variable", "var.");
    index(/^[ \t]*module\s+"([\w-]+)"/gm, "Module", "module.");
    index(/^[ \t]*([\w-]+)\s*=(?!=)/gm, "Attribute");
    for (const block of text.matchAll(/^[ \t]*locals\s*\{([^}]*)\}/gm)) {
      for (const m of block[1]!.matchAll(/(?:^|\n)\s*([\w-]+)\s*=(?!=)/g)) {
        const key = "local." + m[1];
        entries.set(key, [
          {
            label: "Local · " + key,
            start: block.index + block[0].indexOf("{") + 1 + m.index + m[0].indexOf(m[1]!),
            length: m[1]!.length,
          },
        ]);
      }
    }
    for (const m of text.matchAll(/^[ \t]*(resource|data)\s+"([\w-]+)"\s+"([\w-]+)"/gm)) {
      const key = (m[1] === "data" ? "data." : "") + m[2] + "." + m[3];
      entries.set(key, [{ label: m[1] + " · " + key, start: m.index + m[0].lastIndexOf(m[3]!), length: m[3]!.length }]);
    }
  } else if (language === "cypher") {
    index(/\b(?:MATCH|CREATE|MERGE)\s*\(\s*([a-zA-Z_]\w*)\s*(?=\))/gi, "Graph binding");
    index(/(?:\(|-\[)\s*([a-zA-Z_]\w*)\s*(?=[:{\]])/g, "Graph binding");
    index(/\bAS\s+([a-zA-Z_]\w*)/gi, "Query alias");
  }
  return (offset) => {
    const before = text.slice(0, offset);
    const word = /^[\w-]+/.exec(text.slice(offset).replace(/^\$\{?/, ""))?.[0];
    if (!word) return;
    const prefix = language === "hcl" ? (/(?:data\.)?[\w-]+\.$/.exec(before)?.[0] ?? "") : "";
    const list = entries.get(prefix + word);
    if (!list && ["var.", "module.", "local."].includes(prefix))
      return { label: prefix + word + " · declaration outside excerpt" };
    return list?.findLast((item) => item.start! <= offset) ?? (language === "hcl" ? list?.[0] : undefined);
  };
}

import { parser } from "@lezer/python";
import type { SyntaxNode } from "@lezer/common";
import type { Lookup, Info } from "./local-symbols.js";

export function pythonSymbols(text: string): Lookup {
  const tree = parser.parse(text);
  const scopes = new Map<number, Map<string, Info[]>>();
  function enclosing(node: SyntaxNode | null): SyntaxNode | null {
    while (node && !["FunctionDefinition", "ClassDefinition", "Script"].includes(node.name)) node = node.parent;
    return node;
  }
  const slice = (node: SyntaxNode) => text.slice(node.from, node.to);
  tree.iterate({
    enter(ref) {
      if (ref.name !== "VariableName") return;
      const node = ref.node;
      const parent = node.parent!;
      let owner = enclosing(parent);
      let label: string;
      const name = slice(node);
      switch (parent.name) {
        case "ClassDefinition":
        case "FunctionDefinition":
          owner = enclosing(parent.parent);
          label = text.slice(parent.from, parent.getChild("Body")?.from ?? node.to).replace(/\s+/g, " ");
          break;
        case "ParamList":
          if (node.prevSibling?.name === "AssignOp") return;
          label = "Parameter · " + name + (node.nextSibling?.name === "TypeDef" ? slice(node.nextSibling) : "");
          break;
        case "AssignStatement":
          if (parent.firstChild?.from !== node.from) return;
          label = slice(parent).split("\n")[0]!;
          break;
        default:
          return;
      }
      const scope = owner?.getChild("Body")?.from ?? -1;
      const entries = scopes.get(scope) ?? new Map<string, Info[]>();
      const list = entries.get(name) ?? [];
      list.push({ start: node.from, length: name.length, label: label.slice(0, 200) });
      entries.set(name, list);
      scopes.set(scope, entries);
    },
  });
  return (offset) => {
    const token = tree.resolveInner(offset, 1);
    if (token.name !== "VariableName") return;
    for (let scope = enclosing(token); scope; scope = enclosing(scope.parent)) {
      const candidates = scopes.get(scope.getChild("Body")?.from ?? -1)?.get(slice(token));
      const item = candidates?.findLast((entry) => entry.start! <= offset) ?? candidates?.[0];
      if (item) return item;
    }
    return;
  };
}

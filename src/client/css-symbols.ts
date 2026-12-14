import { getCSSLanguageService } from "vscode-css-languageservice";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { Lookup } from "./local-symbols.js";
const css = getCSSLanguageService({
  clientCapabilities: { textDocument: { hover: { contentFormat: ["plaintext"] } } },
});
export function cssSymbols(document: TextDocument): Lookup {
  const sheet = css.parseStylesheet(document);
  return (_, position) => {
    const def = css.findDefinition(document, position, sheet);
    if (def && def.uri === document.uri) {
      const start = document.offsetAt(def.range.start);
      return { label: "CSS · " + document.getText(def.range), start, length: document.offsetAt(def.range.end) - start };
    }
    const contents = css.doHover(document, position, sheet)?.contents;
    if (contents && typeof contents === "object" && "value" in contents)
      return { label: contents.value.split("\n")[0]! };
    return;
  };
}

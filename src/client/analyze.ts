import ts from "typescript-service";
import type { TextDocumentPositionParams } from "vscode-languageserver-protocol/browser.js";

// This host sees one citation and bundled standard types. Never resolve imports from disk or the network.
export function analyze(file: string, text: string, library: string) {
  const snapshots = new Map([
    [file, ts.ScriptSnapshot.fromString(text)],
    ["/lib.d.ts", ts.ScriptSnapshot.fromString(library)],
  ]);
  const service = ts.createLanguageService({
    getCompilationSettings: () => ({
      allowJs: true,
      checkJs: true,
      noResolve: true,
      types: [],
      target: ts.ScriptTarget.ESNext,
      jsx: ts.JsxEmit.Preserve,
    }),
    getCurrentDirectory: () => "/",
    getDefaultLibFileName: () => "/lib.d.ts",
    getScriptFileNames: () => [...snapshots.keys()],
    getScriptVersion: () => "1",
    getScriptSnapshot: (name) => snapshots.get(name),
    fileExists: (name) => snapshots.has(name),
    readFile: () => undefined,
  });
  const source = service.getProgram()!.getSourceFile(file)!;
  const offset = ({ position: p }: TextDocumentPositionParams) =>
    source.getPositionOfLineAndCharacter(p.line, p.character);
  return {
    dispose: () => service.dispose(),
    hover(params: TextDocumentPositionParams) {
      const info = service.getQuickInfoAtPosition(file, offset(params));
      const label = ts.displayPartsToString(info?.displayParts);
      return label && label !== "any" ? { contents: { language: "typescript", value: label } } : null;
    },
    definition(params: TextDocumentPositionParams) {
      const def = service.getDefinitionAtPosition(file, offset(params))?.find((d) => d.fileName === file);
      if (!def) return null;
      const { start, length } = def.textSpan;
      return {
        uri: params.textDocument.uri,
        range: {
          start: source.getLineAndCharacterOfPosition(start),
          end: source.getLineAndCharacterOfPosition(start + length),
        },
      };
    },
  };
}

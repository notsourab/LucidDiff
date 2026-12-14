import { Buffer } from "buffer/";
import { DockerfileParser } from "dockerfile-ast";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { Lookup, Info } from "./local-symbols.js";
export function dockerSymbols(document: TextDocument): Lookup {
  const text = document.getText();
  // dockerfile-ast checks the UTF-8 BOM with Buffer even in its string parser.
  if (!("Buffer" in globalThis)) Object.assign(globalThis, { Buffer });
  const file = DockerfileParser.parse(text);
  const entries: Info[] = [];
  for (const stage of file.getFROMs()) {
    const name = stage.getBuildStage();
    const range = stage.getBuildStageRange();
    if (name && range)
      entries.push({ label: "Build stage · " + name, start: document.offsetAt(range.start), length: name.length });
  }
  for (const prop of [
    ...file.getARGs().map((a) => a.getProperty()),
    ...file.getENVs().flatMap((e) => e.getProperties()),
  ]) {
    if (prop)
      entries.push({
        label: "Build variable · " + prop.getName(),
        start: document.offsetAt(prop.getNameRange().start),
        length: prop.getName().length,
      });
  }
  entries.sort((a, b) => a.start! - b.start!);
  return (offset, position) => {
    const name = /^[\w-]+/.exec(text.slice(offset))?.[0];
    const entry = entries.findLast(
      (item) => item.start! <= offset && text.slice(item.start!, item.start! + item.length!) === name,
    );
    if (entry) return entry;
    const instruction = file.getInstructions().find((i) => i.getInstructionRange().start.line === position.line);
    if (instruction && instruction.getInstructionRange().start.character === position.character)
      return { label: instruction.getKeyword() + " · " + (instruction.getArgumentsContent() ?? "").slice(0, 150) };
    return;
  };
}

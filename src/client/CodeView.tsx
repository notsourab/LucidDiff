import { useMemo, useRef, useState } from "react";
import { highlight } from "./highlight";
import "./source.css";

type Hint = { label: string; line?: number | undefined };
export default function CodeView({ file, start, text }: { file: string; start: number; text: string }) {
  const { rows, language, extension, semantic } = useMemo(() => highlight(file, text), [file, text]);
  const [hint, setHint] = useState<Hint>();
  const [target, setTarget] = useState<number>();
  const code = useRef<HTMLElement>(null);
  const pinned = useRef(false);
  const request = useRef(0);
  async function lookup(line: number, character: number) {
    const id = ++request.current;
    setTarget(undefined);
    setHint({ label: "Checking symbol…" });
    try {
      const { inspect } = await import("./source-lsp");
      const result = await inspect(text, language, extension, { line, character });
      if (id === request.current)
        setHint({ label: result.label ?? "No symbol information in this excerpt", line: result.line });
    } catch {
      if (id === request.current) setHint({ label: "Language service unavailable" });
    }
  }
  function jump(line: number) {
    setTarget(line);
    code.current?.children[line]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  return (
    <div className="citation">
      <div className="citation-bar">
        <strong>{language}</strong>
        {semantic && <span>Hover or select a symbol for details</span>}
      </div>
      <pre>
        <code ref={code}>
          {rows.map((row, line) => (
            <span className="code-line" key={line} data-line={start + line} data-target={line === target}>
              {row.map(({ text, classes, symbol, character }) =>
                symbol ? (
                  <button
                    type="button"
                    key={character}
                    className={classes}
                    onMouseEnter={() => !pinned.current && lookup(line, character)}
                    onFocus={() => lookup(line, character)}
                    onClick={() => {
                      pinned.current = true;
                      void lookup(line, character);
                    }}
                  >
                    {text}
                  </button>
                ) : (
                  <span key={character} className={classes}>
                    {text}
                  </span>
                ),
              )}
              {line < rows.length - 1 ? "\n" : ""}
            </span>
          ))}
        </code>
      </pre>
      {hint && (
        <div className="citation-hint" role="status">
          <span>{hint.label}</span>
          {hint.line !== undefined && (
            <button type="button" onClick={() => jump(hint.line!)}>
              Definition · L{start + hint.line}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss symbol information"
            onClick={() => {
              pinned.current = false;
              request.current++;
              setHint(undefined);
              setTarget(undefined);
            }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

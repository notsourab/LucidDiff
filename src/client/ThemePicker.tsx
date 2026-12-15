import { useRef, useState } from "react";
import { parseIterm } from "./iterm.js";
import {
  applyScheme, importedSchemes, savedScheme, saveImports, schemeNames, selectionId, type Selection,
} from "./themes.js";

export function ThemePicker() {
  const input = useRef<HTMLInputElement>(null);
  const [imports, setImports] = useState(importedSchemes);
  const [selected, setSelected] = useState(savedScheme);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  function choose(next: Selection) {
    applyScheme(next, true);
    setSelected(next);
    setError("");
  }

  async function load(file: File) {
    setReading(true);
    try {
      if (!/\.itermcolors$/i.test(file.name) || file.size > 1024 * 1024) {
        throw new Error("Choose an .itermcolors file up to 1 MB.");
      }
      const name = file.name.replace(/\.itermcolors$/i, "").trim() || "Custom theme";
      const item = { name, colors: parseIterm(await file.text()) };
      const next = [...imports.filter((entry) => entry.name !== name), item];
      saveImports(next);
      setImports(next);
      choose(item);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this theme.");
    } finally {
      setReading(false);
    }
  }

  function change(id: string) {
    if (id === "import") {
      input.current?.click();
    } else if (id === "remove" && typeof selected !== "string") {
      if (!window.confirm(`Remove “${selected.name}” from this browser?`)) return;
      const next = imports.filter((entry) => entry.name !== selected.name);
      try {
        saveImports(next);
        setImports(next);
        choose("Solarized Light");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not remove this theme.");
      }
    } else {
      const item = schemeNames.find((name) => name === id) ?? imports.find((entry) => selectionId(entry) === id);
      if (item) choose(item);
    }
  }

  return (
    <>
      <select aria-label="Color scheme" title="iTerm2 color scheme" className="scheme-picker"
        value={selectionId(selected)} disabled={reading} onChange={(event) => change(event.currentTarget.value)}>
        {schemeNames.map((name) => <option key={name}>{name}</option>)}
        {imports.length > 0 && (
          <optgroup label="Imported">
            {imports.map((item) => <option key={item.name} value={selectionId(item)}>{item.name}</option>)}
          </optgroup>
        )}
        <option value="import">Import iTerm2 theme…</option>
        {typeof selected !== "string" && <option value="remove">Remove imported theme…</option>}
      </select>
      <input hidden type="file" accept=".itermcolors" ref={input} onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void load(file);
      }} />
      {error && <span className="error" role="alert">{error}</span>}
    </>
  );
}

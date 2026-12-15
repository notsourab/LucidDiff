import { expect, it, vi } from "vitest";
import { contrast, importedSchemes, savedScheme, saveImports, schemeNames, schemes, selectionId, theme } from "../src/client/themes.js";

it.each(schemeNames)("%s keeps text, focus and diagram states legible", (name) => {
  const { colors: c } = theme(name);
  const fills = [c.bg, c.surface, c.sidebar, c.stage, c.current, c.hover,
    c["added-fill"], c["removed-fill"], c["changed-fill"], c["original-fill"]];
  for (const fill of fills) {
    for (const ink of [c.text, c.muted, c.secondary, c.accent, c.added, c.changed, c.removed, c.original, c.keyword]) {
      expect(contrast(ink, fill), ink + " on " + fill).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(c.outline, fill)).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(c["on-accent"], c.accent)).toBeGreaterThanOrEqual(4.5);
});

it("keeps imported colors separate from equally named presets and ignores malformed storage", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  try {
    const item = { name: "Dracula", colors: schemes["Gruvbox Light"] };
    saveImports([item]);
    data.set("luciddiff.theme", selectionId(item));
    expect(savedScheme()).toEqual(item);
    expect(theme(savedScheme())).toEqual(theme("Gruvbox Light"));
    expect(theme("Dracula").dark).toBe(true);
    data.set("luciddiff.importedThemes", JSON.stringify([{ ...item, colors: Array(8).fill("invalid") }]));
    expect(importedSchemes()).toEqual([]);
    expect(savedScheme()).toBe("Solarized Light");
  } finally {
    vi.unstubAllGlobals();
  }
});

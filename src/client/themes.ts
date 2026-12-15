// Background, foreground, ANSI blue, cyan, green, yellow, red and magenta.
// https://github.com/mbadolato/iTerm2-Color-Schemes/tree/master/schemes
export const schemes = {
  "Solarized Light": ["#fdf6e3", "#657b83", "#268bd2", "#2aa198", "#859900", "#b58900", "#dc322f", "#d33682"],
  "Atom One Light": ["#fafafa", "#383a42", "#2f5af3", "#0184bc", "#3f953a", "#d2b67c", "#de3e35", "#950095"],
  "Catppuccin Latte": ["#eff1f5", "#4c4f69", "#1e66f5", "#179299", "#40a02b", "#df8e1d", "#d20f39", "#ea76cb"],
  "GitHub Light Default": ["#ffffff", "#1f2328", "#0969da", "#1b7c83", "#116329", "#4d2d00", "#cf222e", "#8250df"],
  "Gruvbox Light": ["#fbf1c7", "#3c3836", "#458588", "#689d6a", "#98971a", "#d79921", "#cc241d", "#b16286"],
  "Solarized Dark": ["#002b36", "#839496", "#268bd2", "#2aa198", "#859900", "#b58900", "#dc322f", "#d33682"],
  "Atom One Dark": ["#21252b", "#abb2bf", "#61afef", "#56b6c2", "#98c379", "#e5c07b", "#e06c75", "#c678dd"],
  "Catppuccin Mocha": ["#1e1e2e", "#cdd6f4", "#89b4fa", "#94e2d5", "#a6e3a1", "#f9e2af", "#f38ba8", "#f5c2e7"],
  Dracula: ["#282a36", "#f8f8f2", "#bd93f9", "#8be9fd", "#50fa7b", "#f1fa8c", "#ff5555", "#ff79c6"],
  "GitHub Dark Default": ["#0d1117", "#f0f6fc", "#58a6ff", "#39c5cf", "#3fb950", "#d29922", "#ff7b72", "#be8fff"],
  "Gruvbox Dark": ["#282828", "#ebdbb2", "#458588", "#689d6a", "#98971a", "#d79921", "#cc241d", "#b16286"],
  Nord: ["#2e3440", "#d8dee9", "#81a1c1", "#88c0d0", "#a3be8c", "#ebcb8b", "#bf616a", "#b48ead"],
  "TokyoNight Night": ["#1a1b26", "#c0caf5", "#7aa2f7", "#7dcfff", "#9ece6a", "#e0af68", "#f7768e", "#bb9af7"],
} as const;

export type Scheme = keyof typeof schemes;
export type Palette = readonly [string, string, string, string, string, string, string, string];
export type ImportedScheme = { name: string; colors: Palette };
export type Selection = Scheme | ImportedScheme;
export const schemeNames = Object.keys(schemes) as Scheme[];
const storageKey = "luciddiff.theme";

function channels(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function mix(from: string, to: string, amount: number) {
  const target = channels(to);
  return "#" + channels(from).map((n, i) =>
    Math.round(n + (target[i]! - n) * amount).toString(16).padStart(2, "0")).join("");
}

function luminance(hex: string) {
  return channels(hex).reduce((total, channel, i) => {
    const c = channel / 255;
    const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    return total + linear * [0.2126, 0.7152, 0.0722][i]!;
  }, 0);
}

export function contrast(a: string, b: string) {
  const x = luminance(a) + 0.05;
  const y = luminance(b) + 0.05;
  return Math.max(x, y) / Math.min(x, y);
}

export function theme(name: Selection) {
  const [bg, fg, blue, cyan, green, yellow, red, magenta] = typeof name === "string" ? schemes[name] : name.colors;
  const dark = luminance(bg) < luminance(fg);
  const ink = dark ? "#ffffff" : "#000000";
  const tint = (color: string, amount = .12) => mix(bg, color, amount);
  const current = tint(blue, .16);
  const surface = dark ? tint(fg, .06) : mix(bg, "#ffffff", .55);
  const stage = tint(fg, .035);
  const fills = [bg, surface, stage, current, tint(green), tint(yellow), tint(red), tint(cyan)];
  // Terminal colors must also work over tinted rows, marks and code selections.
  function readable(color: string, minimum = 4.6) {
    for (let step = 0; step < 100; step += 2) {
      const candidate = mix(color, ink, step / 100);
      if (fills.every((fill) => contrast(candidate, fill) >= minimum)) return candidate;
    }
    return ink;
  }
  const text = readable(fg, 7);
  const muted = readable(tint(text, .68));
  const accent = readable(blue);
  const added = readable(green);
  const changed = readable(yellow);
  const removed = readable(red);
  return {
    dark,
    colors: {
      bg, surface, text, muted, stage, current, accent, added, changed, removed,
      "on-accent": bg, "current-text": text, "secondary": readable(tint(text, .85)),
      sidebar: tint(fg, .065), line: tint(text, .2), hover: tint(blue, .09),
      outline: readable(tint(text, .48), 3.1), connector: readable(tint(text, .58), 3.2),
      "added-fill": tint(green), "changed-fill": tint(yellow), "removed-fill": tint(red),
      original: readable(cyan), "original-fill": tint(cyan), danger: removed,
      demo: tint(cyan), "demo-text": readable(cyan), keyword: readable(magenta),
    },
  };
}

const importsKey = "luciddiff.importedThemes";

export function importedSchemes(): ImportedScheme[] {
  try {
    const data = JSON.parse(localStorage.getItem(importsKey) ?? "[]");
    if (Array.isArray(data)) return data.filter((item) =>
      typeof item?.name === "string" && item.name.length > 0 &&
      Array.isArray(item.colors) && item.colors.length === 8 &&
      item.colors.every((hex: unknown) => typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex)));
  } catch { /* Malformed or unavailable storage should not prevent startup. */ }
  return [];
}

export function saveImports(items: ImportedScheme[]) {
  try {
    localStorage.setItem(importsKey, JSON.stringify(items));
  } catch {
    throw new Error("Could not save themes. Allow browser storage or free up space and try again.");
  }
}

export function selectionId(selection: Selection) {
  return typeof selection === "string" ? selection : "import:" + selection.name;
}

export function savedScheme(): Selection {
  try {
    const name = localStorage.getItem(storageKey);
    if (name && Object.hasOwn(schemes, name)) return name as Scheme;
    if (name) return importedSchemes().find((item) => selectionId(item) === name) ?? "Solarized Light";
  } catch { /* Storage is optional in private browsing. */ }
  return "Solarized Light";
}

export function applyScheme(name: Selection, remember = false) {
  const { dark, colors } = theme(name);
  const root = document.documentElement;
  root.style.colorScheme = dark ? "dark" : "light";
  for (const [key, value] of Object.entries(colors)) root.style.setProperty("--" + key, value);
  if (remember) {
    try { localStorage.setItem(storageKey, selectionId(name)); } catch { /* Use this tab's selection. */ }
  }
}

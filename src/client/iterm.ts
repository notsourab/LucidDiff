import type { Palette } from "./themes.js";

function dictionary(element: Element | undefined) {
  if (element?.tagName !== "dict") throw new Error("Choose an XML .itermcolors file exported from iTerm2.");
  const entries = new Map<string, Element>();
  const children = element.children;
  for (let i = 0; i < children.length; i += 2) {
    const key = children[i];
    const value = children[i + 1];
    if (key?.tagName !== "key" || !value) throw new Error("The iTerm2 color dictionary is incomplete.");
    entries.set(key.textContent.trim(), value);
  }
  return entries;
}

export function parseIterm(xml: string): Palette {
  if (/<!ENTITY/i.test(xml)) throw new Error("Unsupported XML entities in the color scheme.");
  const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
  if (root.tagName !== "plist" || root.children.length !== 1) {
    throw new Error("Choose an XML .itermcolors file exported from iTerm2.");
  }
  const colors = dictionary(root.children[0]);
  function color(name: string) {
    const key = name + " Color";
    const entry = colors.get(key);
    if (!entry) throw new Error(`This theme is missing ${key}. Export the full preset from iTerm2.`);
    const components = dictionary(entry);
    return "#" + ["Red", "Green", "Blue"].map((channel) => {
      const component = components.get(channel + " Component");
      const value = Number(component?.textContent);
      if (!component?.textContent.trim() || !["real", "integer"].includes(component.tagName) ||
          !Number.isFinite(value) || value < 0 || value > 1) {
        throw new Error(`Invalid ${channel} component in ${key}.`);
      }
      return Math.round(value * 255).toString(16).padStart(2, "0");
    }).join("");
  }
  return [color("Background"), color("Foreground"), color("Ansi 4"), color("Ansi 6"),
    color("Ansi 2"), color("Ansi 3"), color("Ansi 1"), color("Ansi 5")];
}

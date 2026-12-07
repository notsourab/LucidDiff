import type { VGraph } from '../data';

/**
 * The seam the spec asks for ("the rendering layer sits behind its own interface").
 * cx, cy: world point at the centre of the view. z: zoom relative to "fit the whole bounds".
 */
export interface Camera { cx: number; cy: number; z: number }

export interface RendererHandle {
  setGraph(g: VGraph): void;
  setCamera(c: Camera): void;
}

export interface RendererProps {
  initial: VGraph;
  onNodeClick(id: string): void;
  ref?: React.Ref<RendererHandle>;
}

export function fitZoom(bounds: VGraph['bounds'], el: HTMLElement) {
  return Math.min(el.clientWidth / bounds.w, el.clientHeight / bounds.h) * 0.95;
}

/** Hex colour + opacity → rgba(), for renderers without a per-item opacity. */
export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}

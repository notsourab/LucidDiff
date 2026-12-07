// PROTOTYPE (issue #3). Scripted interactions + frame-time stats.
// Each test drives the renderer through the same RendererHandle every animation frame and
// records requestAnimationFrame deltas. That captures main-thread cost (JS, layout, canvas
// draw); GPU time in a separate process may not show up fully.
import type { Camera, RendererHandle } from './renderers/types';
import type { VGraph } from './data';

export interface TestCtx {
  handle: RendererHandle;
  /** map: the graph with these areas' dirs expanded ('all' | 'none' | area index list) */
  mapWith?: (expandedAreas: 'all' | 'none' | number[]) => VGraph;
  nbAt?: (t: number) => VGraph;
  areaCount: number;
  bounds: VGraph['bounds'];
}
export interface Test {
  id: string;
  scenario: 'map' | 'nb';
  label: string;
  setup(ctx: TestCtx): void;
  step(p: number, elapsed: number, ctx: TestCtx): void;
}

export const DURATION = 5000;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Camera paths are in units of the model bounds so they mean the same on every renderer. */
function cam(ctx: TestCtx, fx: number, fy: number, z: number): Camera {
  const b = ctx.bounds;
  return { cx: b.x + b.w * fx, cy: b.y + b.h * fy, z };
}

export const TESTS: Test[] = [
  {
    id: 'map-pan', scenario: 'map', label: 'Map · pan (all expanded, 3× zoom)',
    setup(ctx) { ctx.handle.setGraph(ctx.mapWith!('all')); },
    step(p, _e, ctx) {
      const a = p * Math.PI * 2;
      ctx.handle.setCamera(cam(ctx, 0.5 + 0.35 * Math.sin(a), 0.5 + 0.35 * Math.sin(2 * a), 3));
    },
  },
  {
    id: 'map-zoom', scenario: 'map', label: 'Map · zoom 0.8×→16×→0.8× (all expanded)',
    setup(ctx) { ctx.handle.setGraph(ctx.mapWith!('all')); },
    step(p, _e, ctx) {
      const z = Math.exp(lerp(Math.log(0.8), Math.log(16), Math.sin(p * Math.PI)));
      ctx.handle.setCamera(cam(ctx, 0.42, 0.4, z));
    },
  },
  {
    id: 'map-expand', scenario: 'map', label: 'Map · expand/collapse one area every 250 ms',
    setup(ctx) { ctx.handle.setGraph(ctx.mapWith!('none')); ctx.handle.setCamera(cam(ctx, 0.5, 0.5, 1)); },
    step(_p, elapsed, ctx) {
      const tick = Math.floor(elapsed / 250);
      const self = this as Test & { last?: number };
      if (self.last === tick) return;
      self.last = tick;
      const n = ctx.areaCount, k = tick % (2 * n);
      const open = k < n ? Array.from({ length: k + 1 }, (_, i) => i) : Array.from({ length: 2 * n - k - 1 }, (_, i) => i);
      ctx.handle.setGraph(ctx.mapWith!(open));
    },
  },
  {
    id: 'nb-pan', scenario: 'nb', label: 'Neighbourhood · pan (2× zoom)',
    setup(ctx) { ctx.handle.setGraph(ctx.nbAt!(1)); },
    step(p, _e, ctx) { const a = p * Math.PI * 2; ctx.handle.setCamera(cam(ctx, 0.5 + 0.3 * Math.sin(a), 0.5 + 0.3 * Math.cos(a), 2)); },
  },
  {
    id: 'nb-zoom', scenario: 'nb', label: 'Neighbourhood · zoom 0.8×→8×→0.8×',
    setup(ctx) { ctx.handle.setGraph(ctx.nbAt!(1)); },
    step(p, _e, ctx) { ctx.handle.setCamera(cam(ctx, 0.5, 0.5, Math.exp(lerp(Math.log(0.8), Math.log(8), Math.sin(p * Math.PI))))); },
  },
  {
    id: 'nb-transition', scenario: 'nb', label: 'Neighbourhood · before→after transition, 1.2 s, ping-pong',
    setup(ctx) { ctx.handle.setGraph(ctx.nbAt!(0)); ctx.handle.setCamera(cam(ctx, 0.5, 0.5, 1)); },
    step(_p, elapsed, ctx) {
      const t = (elapsed % 2400) / 1200;
      ctx.handle.setGraph(ctx.nbAt!(t <= 1 ? t : 2 - t));
    },
  },
];

export interface Stats { frames: number; fps: number; p50: number; p95: number; p99: number; max: number; slowPct: number; pass: boolean; invalid: string | null }

export function stats(deltas: number[], hidden: boolean): Stats {
  const d = deltas.slice(3); // drop warm-up frames
  const s = [...d].sort((a, b) => a - b);
  const q = (x: number) => s[Math.min(s.length - 1, Math.floor(x * s.length))] ?? 0;
  const sum = d.reduce((a, b) => a + b, 0);
  const p95 = q(0.95);
  // A hidden or off-screen page gets rAF throttled to ~1 fps, which shows up as frames of 400 ms+.
  // No renderer here stalls that long on its own, so treat it as a void run, not a slow renderer.
  const invalid = hidden ? 'tab hidden' : s[s.length - 1] >= 400 ? 'throttled (page off screen?)' : null;
  return {
    frames: d.length,
    fps: d.length / (sum / 1000),
    p50: q(0.5), p95, p99: q(0.99), max: s[s.length - 1] ?? 0,
    slowPct: (100 * d.filter((x) => x > 20).length) / Math.max(1, d.length),
    // 60 fps target: 95% of frames within one 60 Hz frame (small tolerance for rAF jitter).
    pass: p95 <= 17.5 && !invalid,
    invalid,
  };
}

export function runTest(test: Test, ctx: TestCtx): Promise<Stats> {
  return new Promise((resolve) => {
    (test as Test & { last?: number }).last = undefined;
    test.setup(ctx);
    let hidden = false;
    const deltas: number[] = [];
    let start = 0, prev = 0;
    const frame = (now: number) => {
      if (document.hidden) hidden = true;
      if (!start) { start = prev = now; requestAnimationFrame(frame); return; }
      deltas.push(now - prev);
      prev = now;
      const elapsed = now - start;
      if (elapsed >= DURATION) { resolve(stats(deltas, hidden)); return; }
      test.step(elapsed / DURATION, elapsed, ctx);
      requestAnimationFrame(frame);
    };
    // let the setup render settle before timing
    setTimeout(() => requestAnimationFrame(frame), 400);
  });
}

/** Median of bare rAF deltas with nothing moving: the page's own frame rate right now. */
export function idleFrame(n = 30): Promise<number> {
  return new Promise((resolve) => {
    const d: number[] = [];
    let prev = 0;
    const f = (now: number) => {
      if (prev) d.push(now - prev);
      prev = now;
      if (d.length < n) requestAnimationFrame(f);
      else resolve(d.sort((a, b) => a - b)[d.length >> 1]);
    };
    requestAnimationFrame(f);
  });
}

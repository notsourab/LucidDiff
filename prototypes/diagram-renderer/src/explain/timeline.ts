// PROTOTYPE. A scrubbable clock split into narrated steps. Everything on screen is a pure function
// of (step, p), so scrubbing, stepping and playing all show the same frames.
import { useEffect, useRef, useState } from 'react';

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Progress of a sub-window [a, b] of a step's local p. */
export const win = (p: number, a: number, b: number) => ease(clamp01((p - a) / (b - a)));

export interface Timeline {
  t: number; total: number; step: number; p: number; playing: boolean; starts: number[];
  play(): void; pause(): void; seek(t: number): void; goStep(i: number): void;
}

export function useTimeline(durations: number[], startAtEnd = false): Timeline {
  const starts = durations.reduce<number[]>((acc, _d, i) => [...acc, i === 0 ? 0 : acc[i - 1] + durations[i - 1]], []);
  const total = durations.reduce((a, b) => a + b, 0);
  const [t, setT] = useState(startAtEnd ? total : durations[0] * 0.999);
  const [playing, setPlaying] = useState(false);
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    if (!playing) return;
    let id = 0, prev = performance.now();
    const f = (now: number) => {
      const next = tRef.current + (now - prev) / 1000;
      prev = now;
      if (next >= total) { setT(total); setPlaying(false); return; }
      setT(next);
      id = requestAnimationFrame(f);
    };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, [playing, total]);
  let step = starts.findLastIndex((s) => t >= s);
  if (step < 0) step = 0;
  const p = clamp01((t - starts[step]) / durations[step]);
  return {
    t, total, step, p, playing, starts,
    play: () => { if (tRef.current >= total) setT(0); setPlaying(true); },
    pause: () => setPlaying(false),
    seek: (x) => { setPlaying(false); setT(Math.min(total, Math.max(0, x))); },
    // Jump to the end of a step so its result is fully shown.
    goStep: (i) => { setPlaying(false); const k = Math.min(durations.length - 1, Math.max(0, i)); setT(starts[k] + durations[k] * 0.999); },
  };
}

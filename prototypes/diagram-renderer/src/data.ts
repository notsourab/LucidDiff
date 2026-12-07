// PROTOTYPE (issue #3). Generated diagram data, sized from PathwaysAI.
//
// PathwaysAI today (counted 2026-12-07 with `git ls-files`): 563 source files in
// 114 directories across 9 top-level areas (apps/client 237, neo4j-semantic-layer 101,
// abstraction-engine 76, infra/terraform 75, analysis-engine 61, ...).
// Scale 1x is a file-level Codebase map of that size (600 components, ~1500 relations).
// No real map will be finer-grained than one component per file, so 1x is the
// "largest PathwaysAI map" today; 2x and 5x are growth headroom.

export type Mark = 'same' | 'added' | 'removed' | 'changed';
export type Kind = 'app' | 'infra' | 'data';

export interface VNode {
  id: string;
  label: string;
  x: number; // centre, world units (y grows downward)
  y: number;
  w: number;
  h: number;
  color: string;
  opacity: number;
  isGroup?: boolean; // a collapsed directory: click to expand
}
export interface VEdge {
  id: string;
  source: string;
  target: string;
  color: string;
  opacity: number;
  label?: string;
}
export interface VFrame {
  id: string;
  label: string;
  x: number; // top-left
  y: number;
  w: number;
  h: number;
}
export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Everything a renderer draws. Both scenarios reduce to this. */
export interface VGraph {
  nodes: VNode[];
  edges: VEdge[];
  frames: VFrame[];
  bounds: Bounds; // fixed per model, so the camera doesn't jump on expand
}

export const KIND_COLOR: Record<Kind, string> = { app: '#3b6fb6', infra: '#c46a12', data: '#3a8a3f' };
export const MARK_COLOR: Record<Mark, string> = {
  same: '#6b7280',
  added: '#16a34a',
  removed: '#dc2626',
  changed: '#d97706',
};

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// ---------- Codebase map ----------

interface Comp { id: string; label: string; dir: string; x: number; y: number; kind: Kind }
interface Dir { id: string; label: string; area: string; kind: Kind; box: VFrame; comps: string[] }
export interface MapModel {
  comps: Comp[];
  dirs: Dir[];
  areas: string[];
  rel: [string, string][];
  bounds: Bounds;
  dirOf: Map<string, string>;
}

const AREAS: [string, number, Kind][] = [
  ['apps/client', 237, 'app'],
  ['apps/neo4j-semantic-layer', 101, 'data'],
  ['apps/abstraction-engine', 76, 'app'],
  ['infra/terraform', 75, 'infra'],
  ['apps/analysis-engine', 61, 'app'],
  ['packages/observability-python', 6, 'app'],
  ['apps/neo4j-db', 4, 'data'],
  ['infra/inference', 2, 'infra'],
  ['scripts', 2, 'app'],
];
const WORDS = ['auth', 'graph', 'query', 'session', 'pathway', 'node', 'schema', 'ingest', 'cache', 'render', 'store', 'worker', 'policy', 'vpc', 'bucket', 'model', 'route', 'hook', 'panel', 'client'];
const NODE_W = 150, NODE_H = 36, GAP_X = 30, GAP_Y = 26, PAD = 18, HEAD = 26;

export function makeMap(scale: number): MapModel {
  const r = rng(42 + scale);
  const totalComps = 600 * scale, totalDirs = 114 * scale;
  const weightSum = AREAS.reduce((s, a) => s + a[1], 0);
  const comps: Comp[] = [];
  const dirs: Dir[] = [];
  const dirOf = new Map<string, string>();
  let cid = 0;

  // Decide each dir's components, then shelf-pack dir boxes.
  const plan: { area: string; kind: Kind; n: number }[] = [];
  for (const [area, wgt, kind] of AREAS) {
    const nComps = Math.max(2, Math.round((totalComps * wgt) / weightSum));
    const nDirs = Math.max(1, Math.round((totalDirs * wgt) / weightSum));
    const raw = Array.from({ length: nDirs }, () => 0.3 + r());
    const rs = raw.reduce((a, b) => a + b, 0);
    let left = nComps;
    raw.forEach((v, i) => {
      const n = i === nDirs - 1 ? left : Math.max(1, Math.min(left - (nDirs - 1 - i), Math.round((nComps * v) / rs)));
      left -= n;
      if (n > 0) plan.push({ area, kind, n });
    });
  }
  const boxes = plan.map((p) => {
    const cols = Math.ceil(Math.sqrt(p.n * 1.6));
    const rows = Math.ceil(p.n / cols);
    return { ...p, cols, w: cols * (NODE_W + GAP_X) - GAP_X + PAD * 2, h: rows * (NODE_H + GAP_Y) - GAP_Y + PAD * 2 + HEAD };
  });
  const area = boxes.reduce((s, b) => s + (b.w + 60) * (b.h + 60), 0);
  const maxRow = Math.sqrt(area) * 1.5;
  let x = 0, y = 0, rowH = 0, maxX = 0;
  boxes.forEach((b, i) => {
    if (x > 0 && x + b.w > maxRow) { x = 0; y += rowH + 60; rowH = 0; }
    const id = `${b.area}/${WORDS[i % WORDS.length]}${i}`;
    const box: VFrame = { id, label: id, x, y, w: b.w, h: b.h };
    const d: Dir = { id, label: id.split('/').slice(-2).join('/'), area: b.area, kind: b.kind, box, comps: [] };
    for (let k = 0; k < b.n; k++) {
      const c: Comp = {
        id: `c${cid++}`,
        label: `${WORDS[Math.floor(r() * WORDS.length)]}${WORDS[Math.floor(r() * WORDS.length)].replace(/^./, (m) => m.toUpperCase())}.ts`,
        dir: id,
        kind: b.kind,
        x: x + PAD + (k % b.cols) * (NODE_W + GAP_X) + NODE_W / 2,
        y: y + HEAD + PAD + Math.floor(k / b.cols) * (NODE_H + GAP_Y) + NODE_H / 2,
      };
      comps.push(c);
      d.comps.push(c.id);
      dirOf.set(c.id, id);
    }
    dirs.push(d);
    x += b.w + 60;
    rowH = Math.max(rowH, b.h);
    maxX = Math.max(maxX, x);
  });

  // Relations: ~2.5 per component, mostly local.
  const rel: [string, string][] = [];
  const byDir = new Map(dirs.map((d) => [d.id, d]));
  const byArea = new Map<string, string[]>();
  for (const c of comps) (byArea.get(byDir.get(c.dir)!.area) ?? byArea.set(byDir.get(c.dir)!.area, []).get(byDir.get(c.dir)!.area)!).push(c.id);
  const seen = new Set<string>();
  for (const c of comps) {
    const k = 1 + Math.floor(r() * 4);
    for (let j = 0; j < k; j++) {
      const p = r();
      const pool = p < 0.6 ? byDir.get(c.dir)!.comps : p < 0.85 ? byArea.get(byDir.get(c.dir)!.area)! : null;
      const t = pool ? pool[Math.floor(r() * pool.length)] : comps[Math.floor(r() * comps.length)].id;
      const key = c.id + '>' + t;
      if (t !== c.id && !seen.has(key)) { seen.add(key); rel.push([c.id, t]); }
    }
  }
  return { comps, dirs, areas: AREAS.map((a) => a[0]), rel, dirOf, bounds: { x: 0, y: 0, w: maxX - 60, h: y + rowH } };
}

/** The map as drawn when `expanded` directories are open and all others collapsed to one node. */
export function mapGraph(m: MapModel, expanded: Set<string>): VGraph {
  const nodes: VNode[] = [];
  const frames: VFrame[] = [];
  for (const d of m.dirs) {
    if (expanded.has(d.id)) {
      frames.push(d.box);
      for (const id of d.comps) {
        const c = m.comps[+id.slice(1)];
        nodes.push({ id: c.id, label: c.label, x: c.x, y: c.y, w: NODE_W, h: NODE_H, color: KIND_COLOR[c.kind], opacity: 1 });
      }
    } else {
      nodes.push({
        id: d.id, label: `${d.label} (${d.comps.length})`, isGroup: true,
        x: d.box.x + d.box.w / 2, y: d.box.y + d.box.h / 2, w: Math.min(d.box.w, 220), h: 48,
        color: KIND_COLOR[d.kind], opacity: 1,
      });
    }
  }
  const rep = (c: string) => (expanded.has(m.dirOf.get(c)!) ? c : m.dirOf.get(c)!);
  const edges: VEdge[] = [];
  const seen = new Set<string>();
  for (const [a, b] of m.rel) {
    const s = rep(a), t = rep(b);
    const id = s + '>' + t;
    if (s !== t && !seen.has(id)) { seen.add(id); edges.push({ id, source: s, target: t, color: '#9ca3af', opacity: 0.6 }); }
  }
  return { nodes, edges, frames, bounds: m.bounds };
}

// ---------- Changed-neighbourhood diagram (R5: 20–60 elements) ----------

export interface NNode { id: string; label: string; mark: Mark; before?: { x: number; y: number }; after?: { x: number; y: number }; w?: number; h?: number }
export interface NEdge { id: string; source: string; target: string; mark: 'same' | 'added' | 'removed'; label?: string }
export interface NbModel { nodes: NNode[]; edges: NEdge[]; bounds: Bounds }

/** 24 components + 30 relations = 54 elements, with every kind of change mark. */
export function makeNeighbourhood(): NbModel {
  const r = rng(7);
  const marks: Mark[] = [...Array(14).fill('same'), ...Array(4).fill('added'), ...Array(3).fill('removed'), ...Array(3).fill('changed')];
  const nodes: NNode[] = marks.map((mark, i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const p = { x: 100 + col * 220, y: 80 + row * 150 + (col % 2) * 40 };
    const moved = mark === 'changed' || (mark === 'same' && r() < 0.3);
    const q = moved ? { x: p.x + (r() - 0.5) * 160, y: p.y + (r() - 0.5) * 100 } : p;
    return {
      id: `n${i}`,
      label: `${WORDS[i % WORDS.length]}${mark === 'same' ? '' : ' · ' + mark}`,
      mark,
      before: mark === 'added' ? undefined : p,
      after: mark === 'removed' ? undefined : q,
    };
  });
  const edges: NEdge[] = [];
  const pick = (f: (n: NNode) => boolean) => { const c = nodes.filter(f); return c[Math.floor(r() * c.length)].id; };
  const add = (s: string, t: string, mark: NEdge['mark']) => { if (s !== t && !edges.some((e) => e.source === s && e.target === t)) edges.push({ id: `${s}>${t}`, source: s, target: t, mark }); };
  while (edges.length < 20) add(pick((n) => !!n.before && !!n.after), pick((n) => !!n.before && !!n.after), 'same');
  while (edges.length < 26) add(pick((n) => n.mark === 'added'), pick((n) => !!n.after), 'added');
  while (edges.length < 30) add(pick((n) => n.mark === 'removed'), pick((n) => !!n.before), 'removed');
  return { nodes, edges, bounds: { x: 0, y: 0, w: 1400, h: 640 } };
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** The neighbourhood diagram at transition progress t (0 = before, 1 = after). */
export function neighbourhoodGraph(m: NbModel, t: number): VGraph {
  const e = ease(Math.min(1, Math.max(0, t)));
  const nodes: VNode[] = m.nodes.map((n) => {
    const a = n.before ?? n.after!, b = n.after ?? n.before!;
    const opacity = n.mark === 'added' ? e : n.mark === 'removed' ? 1 - e : 1;
    return {
      id: n.id, label: n.label, w: n.w ?? 160, h: n.h ?? 40,
      x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e,
      color: MARK_COLOR[n.mark], opacity: Math.max(0.02, opacity),
    };
  });
  const edges: VEdge[] = m.edges.map((d) => ({
    id: d.id, source: d.source, target: d.target, color: MARK_COLOR[d.mark], label: d.label,
    opacity: Math.max(0.02, d.mark === 'added' ? e : d.mark === 'removed' ? 1 - e : 0.8),
  }));
  return { nodes, edges, frames: [], bounds: m.bounds };
}

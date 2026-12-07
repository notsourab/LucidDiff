// PROTOTYPE. The shared engine behind the class and state forms: ELK lays out the union of before and
// after once, then every element's look is a function of (step, p). Forms supply node sizes and drawing;
// the engine owns layout, edges in UML/state notation, change marks, the camera and the evidence panel.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import ELK from 'elkjs/lib/elk.bundled.js';
import type { EdgeStyle, StoryBlock, StoryEdge, StoryNode } from './pr28-forms';
import { link } from './pr28';
import { useTimeline, win, lerp } from './timeline';
import { Player } from './Player';

export const ADDED = '#16a34a', REMOVED = '#dc2626', CHANGED = '#d97706', INK = '#4b5563';
export interface NodeState { added: boolean; removed: boolean; changed: boolean; c: number; r: number; stroke: string; w: number; h: number }

interface Box { x: number; y: number; w: number; h: number }
interface Layout { nodes: Record<string, Box>; groups: Record<string, Box>; edges: Record<string, { pts: [number, number][]; label?: Box }>; w: number; h: number }
export const textW = (s: string, px: number, mono = false) => s.length * px * (mono ? 0.61 : 0.56);

// Parent-pointing UML edges are handed to ELK reversed so that, top to bottom, parents sit above children.
const REVERSED: EdgeStyle[] = ['realize', 'extend'];

// Grid placement: nodes sit centred in their cells, groups wrap their members, edges are straight
// lines between box borders (a deployment diagram's communication paths).
function gridLayout<N extends StoryNode>(block: StoryBlock<N>, size: (n: N) => { w: number; h: number }): Layout {
  const { col, row } = block.grid ?? { col: 260, row: 120 };
  const nodes: Layout['nodes'] = {}, groups: Layout['groups'] = {}, edges: Layout['edges'] = {};
  for (const n of block.nodes) {
    const s = size(n), [c, r] = n.cell!;
    nodes[n.id] = { x: c * col + col / 2 - s.w / 2, y: r * row + row / 2 - s.h / 2 + 40, w: s.w, h: s.h };
  }
  const members = (gid: string): string[] => [
    ...block.nodes.filter((n) => n.group === gid).map((n) => n.id),
    ...block.groups.filter((g) => g.parent === gid).flatMap((g) => members(g.id)),
  ];
  for (const g of block.groups) {
    const bs = members(g.id).map((id) => nodes[id]);
    if (!bs.length) continue;
    const x0 = Math.min(...bs.map((b) => b.x)) - 22, y0 = Math.min(...bs.map((b) => b.y)) - 38;
    const x1 = Math.max(...bs.map((b) => b.x + b.w)) + 22, y1 = Math.max(...bs.map((b) => b.y + b.h)) + 18;
    groups[g.id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // Where the line from a box's centre towards (tx, ty) leaves the box.
  const border = (b: Box, tx: number, ty: number): [number, number] => {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
    const k = 1 / Math.max(Math.abs(dx) / (b.w / 2 + 4), Math.abs(dy) / (b.h / 2 + 4), 1e-9);
    return [cx + dx * k, cy + dy * k];
  };
  for (const e of block.edges) {
    const a = nodes[e.from], b = nodes[e.to];
    if (!a || !b) continue;
    const p0 = border(a, b.x + b.w / 2, b.y + b.h / 2), p1 = border(b, a.x + a.w / 2, a.y + a.h / 2);
    const lw = e.label ? textW(e.label, 11) + 10 : 0;
    edges[e.id] = { pts: [p0, p1], label: e.label ? { x: (p0[0] + p1[0]) / 2 - lw / 2, y: (p0[1] + p1[1]) / 2 - 8, w: lw, h: 16 } : undefined };
  }
  const all = [...Object.values(nodes), ...Object.values(groups)];
  return { nodes, groups, edges, w: Math.max(...all.map((b) => b.x + b.w)), h: Math.max(...all.map((b) => b.y + b.h)) };
}

async function layout<N extends StoryNode>(block: StoryBlock<N>, size: (n: N) => { w: number; h: number }, direction: string): Promise<Layout> {
  if (block.nodes.every((n) => n.cell)) return gridLayout(block, size);
  const elk = new ELK();
  const leaf = (n: N) => { const s = size(n); return { id: n.id, width: s.w, height: s.h }; };
  type ElkIn = { id: string; layoutOptions?: Record<string, string>; children?: ElkIn[]; width?: number; height?: number };
  // Children keep authored order (ELK breaks cycles by it): a group sits where its first member is.
  const parentOf = (gid: string) => block.groups.find((g) => g.id === gid)?.parent;
  const childrenOf = (container: string | undefined): ElkIn[] => {
    const out: ElkIn[] = [], seen = new Set<string>();
    for (const n of block.nodes) {
      let g = n.group, top: string | undefined;
      while (g !== container && g !== undefined) { top = g; g = parentOf(g); }
      if (g !== container) continue;
      if (top === undefined) out.push(leaf(n));
      else if (!seen.has(top)) { seen.add(top); out.push(groupNode(top)); }
    }
    return out;
  };
  const groupNode = (gid: string): ElkIn => ({
    id: gid, layoutOptions: { 'elk.padding': '[top=34,left=18,bottom=18,right=18]' }, children: childrenOf(gid),
  });
  const reversed = (e: StoryEdge) => direction === 'DOWN' && REVERSED.includes(e.style);
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': direction, 'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.layered.spacing.nodeNodeBetweenLayers': '64',
      'elk.spacing.nodeNode': '36', 'elk.spacing.edgeNode': '20', 'elk.spacing.edgeEdge': '14', 'elk.spacing.edgeLabel': '4',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.edgeLabels.inline': 'false',
      // Authored order wins: an edge that points back to an earlier node is a back edge (a reload, a retry).
      'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER', 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    },
    children: childrenOf(undefined),
    // ELK routes self-loops too, so it leaves room for them.
    edges: block.edges.map((e) => ({
      id: e.id, sources: [reversed(e) ? e.to : e.from], targets: [reversed(e) ? e.from : e.to],
      labels: e.label ? [{ text: e.label, width: textW(e.label, 11) + 10, height: 16 }] : [],
    })),
  };
  const res = (await elk.layout(graph)) as unknown as { width?: number; height?: number };
  const abs: Record<string, { x: number; y: number }> = { root: { x: 0, y: 0 } };
  const nodes: Layout['nodes'] = {}, groups: Layout['groups'] = {};
  type ElkN = { id: string; x?: number; y?: number; width?: number; height?: number; children?: ElkN[] };
  const walk = (n: ElkN, ox: number, oy: number) => {
    for (const c of n.children ?? []) {
      const x = ox + (c.x ?? 0), y = oy + (c.y ?? 0);
      abs[c.id] = { x, y };
      const box = { x, y, w: c.width ?? 0, h: c.height ?? 0 };
      if (block.groups.some((g) => g.id === c.id)) groups[c.id] = box; else nodes[c.id] = box;
      walk(c, x, y);
    }
  };
  walk(res as ElkN, 0, 0);
  const edges: Layout['edges'] = {};
  type ElkE = { id: string; container?: string; sections?: { startPoint: { x: number; y: number }; endPoint: { x: number; y: number }; bendPoints?: { x: number; y: number }[] }[]; labels?: { x?: number; y?: number; width?: number; height?: number }[] };
  for (const e of (res as { edges?: ElkE[] }).edges ?? []) {
    const o = abs[e.container ?? 'root'] ?? { x: 0, y: 0 };
    const s = e.sections?.[0];
    if (!s) continue;
    let pts = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map((q) => [q.x + o.x, q.y + o.y] as [number, number]);
    const src = block.edges.find((x) => x.id === e.id)!;
    if (reversed(src)) pts = pts.reverse();
    const l = e.labels?.[0];
    edges[e.id] = { pts, label: l && { x: (l.x ?? 0) + o.x, y: (l.y ?? 0) + o.y, w: l.width ?? 0, h: l.height ?? 0 } };
  }
  for (const e of block.edges.filter((x) => x.from === x.to && !edges[x.id])) {
    const b = nodes[e.from];
    if (!b) continue;
    const x0 = b.x + b.w * 0.3, x1 = b.x + b.w * 0.7;
    edges[e.id] = { pts: [[x1, b.y], [x1, b.y - 34], [x0, b.y - 34], [x0, b.y]], label: e.label ? { x: b.x + b.w / 2 - (textW(e.label, 11) + 10) / 2, y: b.y - 70, w: textW(e.label, 11) + 10, h: 16 } : undefined };
  }
  return { nodes, groups, edges, w: res.width ?? 800, h: res.height ?? 400 };
}

const pathD = (pts: [number, number][]) => pts.map((q, i) => `${i ? 'L' : 'M'}${q[0]},${q[1]}`).join(' ');

function pointAlong(pts: [number, number][], f: number): [number, number] {
  const seg = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  let d = f * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]) { const k = seg[i] ? d / seg[i] : 0; return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)]; }
    d -= seg[i];
  }
  return pts[pts.length - 1];
}

const HEAD: Record<EdgeStyle, 'hollow' | 'open' | 'filled'> = { realize: 'hollow', extend: 'hollow', depend: 'open', assoc: 'open', transition: 'filled' };
const DASHED: Record<EdgeStyle, boolean> = { realize: true, extend: false, depend: true, assoc: false, transition: false };

export interface StoryProps<N extends StoryNode> {
  form: string;
  block: StoryBlock<N>;
  direction: 'RIGHT' | 'DOWN';
  size: (n: N) => { w: number; h: number };
  drawNode: (n: N, s: NodeState) => ReactNode;
  title: (n: N) => string;
  legend: ReactNode;
}

export function StoryDiagram<N extends StoryNode>({ form, block, direction, size, drawNode, title, legend }: StoryProps<N>) {
  const [lay, setLay] = useState<Layout | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const tl = useTimeline(block.steps.map((s) => s.dur ?? 4));
  useEffect(() => { layout(block, size, direction).then(setLay); }, [block, size, direction]);

  const when = useMemo(() => {
    const add: Record<string, number> = {}, rem: Record<string, number> = {}, chg: Record<string, number> = {};
    block.steps.forEach((s, i) => { s.add?.forEach((id) => (add[id] = i)); s.remove?.forEach((id) => (rem[id] = i)); s.change?.forEach((id) => (chg[id] = i)); });
    return { add, rem, chg };
  }, [block]);

  if (!lay) return <div style={{ padding: 24 }}>Laying out…</div>;
  const { step, p } = tl;
  const cur = block.steps[step];
  const last = block.steps.length - 1;
  const phase = (k: number | undefined) => (k === undefined ? 1 : step > k ? 1 : step === k ? win(p, 0, 0.7) : 0);
  const appear = (id: string) => phase(when.add[id]);
  const removal = (id: string) => (when.rem[id] === undefined ? 0 : phase(when.rem[id]));
  const change = (id: string) => (when.chg[id] === undefined ? 0 : phase(when.chg[id]));
  const isAdded = (id: string) => when.add[id] !== undefined && step >= when.add[id];
  const isRemoved = (id: string) => when.rem[id] !== undefined && step >= when.rem[id];
  const isChanged = (id: string) => when.chg[id] !== undefined && step >= when.chg[id];
  const focusSet = new Set(cur.focus ?? cur.trace ?? []);
  // The edges a trace walks are part of its focus too.
  cur.trace?.slice(1).forEach((to, i) => {
    const from = cur.trace![i];
    block.edges.filter((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from)).forEach((e) => focusSet.add(e.id));
  });
  const dim = (id: string) => (focusSet.size === 0 || focusSet.has(id) ? 1 : 0.3);

  // A token hops along the edges between consecutive trace nodes; the node it is in is highlighted.
  let dot: [number, number] | null = null, at: string | null = null;
  if (cur.trace) {
    const hops = cur.trace.slice(1).map((to, i) => {
      const from = cur.trace![i];
      const e = block.edges.find((x) => x.from === from && x.to === to) ?? block.edges.find((x) => x.from === to && x.to === from);
      const pts = e && lay.edges[e.id]?.pts;
      return pts && (e!.from === from ? pts : [...pts].reverse());
    });
    const f = Math.min(0.9999, p / 0.85) * hops.length;
    const h = Math.floor(f);
    if (p < 0.95 && hops[h]) dot = pointAlong(hops[h]!, f - h);
    at = p >= 0.85 ? cur.trace[cur.trace.length - 1] : f - h > 0.9 ? cur.trace[h + 1] : cur.trace[h];
  }

  // Camera: each step frames what it talks about plus its on-screen neighbours; traces and the last step show all.
  const full = { x: -30, y: -70, w: lay.w + 60, h: lay.h + 100 };
  const frame = (i: number) => {
    if (i < 0 || !follow) return full;
    const s = block.steps[i];
    if (s.trace || i === last) return full;
    const own = [...(s.focus ?? []), ...(s.add ?? []), ...(s.remove ?? []), ...(s.change ?? [])];
    const shownBy = (id: string) => block.steps.findIndex((t) => t.add?.includes(id)) <= i;
    const ids = new Set(own);
    // Pull in neighbours only when a step is about a single element; otherwise frame exactly what it names.
    const nodeCount = own.filter((id) => lay.nodes[id]).length;
    if (nodeCount <= 1) for (const e of block.edges) {
      if (own.includes(e.id)) { ids.add(e.from); ids.add(e.to); }
      if (!shownBy(e.id)) continue;
      if (own.includes(e.from) && shownBy(e.to)) ids.add(e.to);
      if (own.includes(e.to) && shownBy(e.from)) ids.add(e.from);
    }
    const pts: [number, number][] = [];
    for (const id of ids) {
      const b = lay.nodes[id] ?? lay.groups[id];
      if (b) pts.push([b.x, b.y], [b.x + b.w, b.y + b.h]);
      lay.edges[id]?.pts.forEach((q) => pts.push(q));
    }
    if (!pts.length) return full;
    let x0 = Math.min(...pts.map((q) => q[0])) - 40, y0 = Math.min(...pts.map((q) => q[1])) - 60;
    let x1 = Math.max(...pts.map((q) => q[0])) + 40, y1 = Math.max(...pts.map((q) => q[1])) + 40;
    // Never zoom past half the diagram's size, so a step keeps its surroundings.
    const minW = Math.min(full.w, Math.max(760, full.w * 0.5)), minH = Math.min(full.h, Math.max(380, full.h * 0.5));
    if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
    if (y1 - y0 < minH) { const c = (y0 + y1) / 2; y0 = c - minH / 2; y1 = c + minH / 2; }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const fa = frame(step - 1), fb = frame(step), k = step === 0 ? 1 : win(p, 0, 0.35);
  const vb = { x: lerp(fa.x, fb.x, k), y: lerp(fa.y, fb.y, k), w: lerp(fa.w, fb.w, k), h: lerp(fa.h, fb.h, k) };
  const sel = block.nodes.find((n) => n.id === selected);
  const colors = [INK, ADDED, REMOVED];
  const marker = (style: EdgeStyle, color: string) => `url(#${HEAD[style]}-${color.slice(1)})`;
  const btn: React.CSSProperties = { border: '1px solid #d1d5db', background: '#fff', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 12 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>{form}</b>
        <span style={{ color: '#374151' }}>{block.question}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#6b7280' }}>{legend}</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} style={{ flex: 1, minWidth: 0, height: '100%' }} preserveAspectRatio="xMidYMid meet">
          <defs>
            {colors.map((c) => (
              <g key={c}>
                <marker id={`filled-${c.slice(1)}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path d="M0,0 L10,5 L0,10 z" fill={c} />
                </marker>
                <marker id={`open-${c.slice(1)}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path d="M0,0 L10,5 L0,10" fill="none" stroke={c} strokeWidth={1.4} />
                </marker>
                <marker id={`hollow-${c.slice(1)}`} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="15" markerHeight="15" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path d="M0,0 L12,6 L0,12 z" fill="#fff" stroke={c} strokeWidth={1.3} />
                </marker>
              </g>
            ))}
            {block.edges.map((e) => {
              const g = lay.edges[e.id];
              if (!g) return null;
              const removed = isRemoved(e.id), r = removal(e.id);
              const drawn = removed ? Math.max(0.0001, 1 - r) : appear(e.id);
              return (
                <mask key={e.id} id={`m-${e.id}`} maskUnits="userSpaceOnUse" x={vb.x - 2000} y={vb.y - 2000} width={vb.w + 4000} height={vb.h + 4000}>
                  <path d={pathD(g.pts)} fill="none" stroke="#fff" strokeWidth={30} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - drawn} />
                </mask>
              );
            })}
          </defs>
          {block.groups.map((gr) => {
            const b = lay.groups[gr.id];
            const a = appear(gr.id);
            if (!b || a === 0) return null;
            return (
              <g key={gr.id} opacity={a * (focusSet.size === 0 || focusSet.has(gr.id) || [...focusSet].some((id) => block.nodes.find((n) => n.id === id)?.group === gr.id) ? 1 : 0.5)}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={6} fill={gr.parent ? '#fff7f7' : '#faf7ff'} stroke={isAdded(gr.id) ? ADDED : '#cbd5e1'} strokeDasharray="6 4" strokeWidth={1.2} />
                <path d={`M${b.x},${b.y + 26} h${textW(gr.label, 12) + 26} l8,-8 v-18`} fill="none" stroke={isAdded(gr.id) ? ADDED : '#cbd5e1'} />
                <text x={b.x + 10} y={b.y + 17} fontSize={12} fontWeight={600} fill="#475569">{gr.label}</text>
              </g>
            );
          })}
          {block.edges.map((e) => {
            const g = lay.edges[e.id];
            if (!g) return null;
            const a = appear(e.id), r = removal(e.id);
            if (a === 0) return null;
            const removed = isRemoved(e.id);
            const color = removed ? REMOVED : isAdded(e.id) ? ADDED : INK;
            const drawn = removed ? Math.max(0.0001, 1 - r) : a;
            const ghost = removed && r > 0.99;
            const op = (removed ? lerp(1, 0.4, r) : 1) * dim(e.id);
            const dashed = DASHED[e.style] || ghost;
            const selfLoop = e.from === e.to && g.pts.length === 4 && g.pts[1][1] === g.pts[0][1] - 34;
            const d = selfLoop
              ? `M${g.pts[0][0]},${g.pts[0][1]} C${g.pts[1][0]},${g.pts[1][1] - 20} ${g.pts[2][0]},${g.pts[2][1] - 20} ${g.pts[3][0]},${g.pts[3][1]}`
              : pathD(g.pts);
            return (
              <g key={e.id} opacity={op}>
                <path d={d} fill="none" stroke={color} strokeWidth={isAdded(e.id) ? 1.9 : 1.4} strokeDasharray={dashed ? '6 4' : undefined}
                  mask={ghost ? undefined : `url(#m-${e.id})`} markerEnd={drawn > 0.97 ? marker(e.style, color) : undefined} />
                {g.label && e.label && (
                  <g opacity={drawn > 0.6 || ghost ? 1 : 0}>
                    <rect x={g.label.x - 2} y={g.label.y - 1} width={g.label.w + 4} height={g.label.h + 2} rx={3} fill="#fff" opacity={0.92} />
                    <text x={g.label.x + g.label.w / 2} y={g.label.y + 12} textAnchor="middle" fontSize={11} fontStyle={e.style === 'transition' ? undefined : 'italic'} fill={removed ? REMOVED : '#374151'} textDecoration={removed ? 'line-through' : undefined}>
                      {e.style === 'depend' && e.label === 'uses' || e.label === 'throws' ? `«${e.label}»` : e.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          {block.nodes.map((n) => {
            const b = lay.nodes[n.id];
            const a = appear(n.id);
            if (!b || a === 0) return null;
            const r = removal(n.id), removed = isRemoved(n.id), added = isAdded(n.id), changed = isChanged(n.id);
            const stroke = removed ? REMOVED : added ? ADDED : changed ? CHANGED : '#94a3b8';
            const s = lerp(0.85, 1, a);
            const live = at === n.id || (cur.focus?.includes(n.id) && !cur.trace);
            const pulse = live ? 0.5 + 0.5 * Math.sin(p * Math.PI * 4) : 0;
            return (
              <g key={n.id} opacity={a * dim(n.id) * (removed ? lerp(1, 0.45, r) : 1)} style={{ cursor: 'pointer' }} onClick={() => setSelected(n.id)}
                transform={`translate(${b.x + b.w / 2},${b.y + b.h / 2}) scale(${s}) translate(${-b.w / 2},${-b.h / 2})`}>
                {(pulse > 0 || at === n.id) && <rect x={-5} y={-5} width={b.w + 10} height={b.h + 10} rx={10} fill="none" stroke={at === n.id ? '#2563eb' : stroke} strokeWidth={2.5} opacity={at === n.id ? 0.9 : pulse * 0.6} />}
                {drawNode(n, { added, removed, changed, c: change(n.id), r, stroke, w: b.w, h: b.h })}
                {(added || changed || removed) && (
                  <g transform={`translate(${b.w - 2},2)`}>
                    <circle r={8} fill={removed ? REMOVED : added ? ADDED : CHANGED} />
                    <text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">{removed ? '−' : added ? '+' : '~'}</text>
                  </g>
                )}
              </g>
            );
          })}
          {dot && <circle cx={dot[0]} cy={dot[1]} r={7} fill="#2563eb" stroke="#fff" strokeWidth={2} />}
        </svg>
        {sel && (
          <aside style={{ width: 300, borderLeft: '1px solid #e5e7eb', padding: 14, fontSize: 13, overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{title(sel)}</b><button onClick={() => setSelected(null)} style={{ border: 0, background: 'none', cursor: 'pointer' }}>✕</button></div>
            <p style={{ margin: '8px 0' }}>{when.add[sel.id] !== undefined ? 'Added in this PR.' : when.rem[sel.id] !== undefined ? 'Removed in this PR.' : when.chg[sel.id] !== undefined ? 'Changed in this PR.' : 'Unchanged by this PR.'} {sel.note}</p>
            {sel.sources.length > 0 && <b>Evidence</b>}
            <ul style={{ paddingLeft: 18 }}>
              {sel.sources.map((s, i) => (
                <li key={i}><a href={link(s)} target="_blank" rel="noreferrer">{s.path.split('/').slice(-2).join('/')}{s.line ? `:${s.line}` : ''}</a> <span style={{ color: '#6b7280' }}>({s.at}{s.label ? `, ${s.label}` : ''})</span></li>
              ))}
            </ul>
          </aside>
        )}
      </div>
      <Player tl={tl} captions={block.steps.map((s) => s.caption)} extra={
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button style={btn} onClick={() => tl.goStep(0)}>Before</button>
          <button style={btn} onClick={() => tl.goStep(last)}>After</button>
          <label style={{ fontSize: 12, color: '#374151', whiteSpace: 'nowrap' }}><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow narration</label>
        </span>
      } />
    </div>
  );
}

export function LegendLine({ label, dashed, head }: { label: string; dashed?: boolean; head: 'hollow' | 'open' | 'filled' }) {
  return (
    <span style={{ marginLeft: 12, whiteSpace: 'nowrap' }}>
      <svg width={30} height={12} style={{ verticalAlign: 'middle' }}>
        <line x1={1} y1={6} x2={head === 'hollow' ? 19 : 26} y2={6} stroke={INK} strokeWidth={1.4} strokeDasharray={dashed ? '4 3' : undefined} />
        {head === 'hollow' && <path d="M19,1 L29,6 L19,11 z" fill="#fff" stroke={INK} />}
        {head === 'open' && <path d="M21,1 L28,6 L21,11" fill="none" stroke={INK} strokeWidth={1.4} />}
        {head === 'filled' && <path d="M21,1 L29,6 L21,11 z" fill={INK} />}
      </svg>{' '}{label}
    </span>
  );
}

export function MarkLegend() {
  return (
    <>
      {[[ADDED, 'added'], [CHANGED, 'changed'], [REMOVED, 'removed']].map(([c, l]) => (
        <span key={l} style={{ marginLeft: 12, whiteSpace: 'nowrap' }}><span style={{ display: 'inline-block', width: 10, height: 10, border: `2px solid ${c}`, borderRadius: 3, verticalAlign: 'middle' }} /> {l}</span>
      ))}
    </>
  );
}

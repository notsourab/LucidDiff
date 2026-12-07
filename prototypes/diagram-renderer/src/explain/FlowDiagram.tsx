// PROTOTYPE. Our own flow form: ELK lays out the union of before and after once (so a box only moves
// if it really moved), then every element's look is a function of the current step and its progress.
import { useEffect, useMemo, useState } from 'react';
import ELK from 'elkjs/lib/elk.bundled.js';
import type { FlowBlock, FlowNode } from './pr28';
import { link } from './pr28';
import { useTimeline, win, lerp } from './timeline';
import { Player } from './Player';

const KIND: Record<string, { fill: string; bar: string }> = {
  frontend: { fill: '#eef4ff', bar: '#3b6fb6' },
  backend: { fill: '#f3f0ff', bar: '#6d4fc2' },
  database: { fill: '#ecfdf3', bar: '#2f855a' },
};
const ADDED = '#16a34a', REMOVED = '#dc2626', CHANGED = '#d97706';

interface Box { x: number; y: number; w: number; h: number }
interface Layout { nodes: Record<string, Box>; groups: Record<string, Box>; edges: Record<string, { pts: [number, number][]; label?: { x: number; y: number; w: number; h: number } }>; w: number; h: number }

const textW = (s: string, px: number) => s.length * px * 0.56;

async function layout(block: FlowBlock): Promise<Layout> {
  const elk = new ELK();
  const size = (n: FlowNode) => ({ width: Math.max(textW(n.label, 13), textW(n.sub, 11), textW(n.subBefore ?? '', 11)) + 34, height: 50 });
  const leaf = (n: FlowNode) => ({ id: n.id, ...size(n) });
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.layered.spacing.nodeNodeBetweenLayers': '70',
      'elk.spacing.nodeNode': '28', 'elk.spacing.edgeNode': '18', 'elk.spacing.edgeEdge': '12',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.edgeLabels.inline': 'false',
    },
    children: [
      ...block.groups.map((g) => ({
        id: g.id, layoutOptions: { 'elk.padding': '[top=34,left=18,bottom=18,right=18]' },
        children: block.nodes.filter((n) => n.group === g.id).map(leaf),
      })),
      ...block.nodes.filter((n) => !n.group).map(leaf),
    ],
    edges: block.edges.map((e) => ({
      id: e.id, sources: [e.from], targets: [e.to],
      labels: e.label ? [{ text: e.label, width: textW(e.label, 11) + 10, height: 16 }] : [],
    })),
  };
  const res = (await elk.layout(graph)) as unknown as { width?: number; height?: number; edges?: unknown[]; children?: unknown[] };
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
    const pts = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map((q) => [q.x + o.x, q.y + o.y] as [number, number]);
    const l = e.labels?.[0];
    edges[e.id] = { pts, label: l && { x: (l.x ?? 0) + o.x, y: (l.y ?? 0) + o.y, w: l.width ?? 0, h: l.height ?? 0 } };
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

export function FlowDiagram({ block, form = 'Flow' }: { block: FlowBlock; form?: string }) {
  const [lay, setLay] = useState<Layout | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const tl = useTimeline(block.steps.map((s) => s.dur ?? 3.5));
  useEffect(() => { layout(block).then(setLay); }, [block]);

  // Which step each id appears in, disappears in, or changes in.
  const when = useMemo(() => {
    const add: Record<string, number> = {}, rem: Record<string, number> = {}, chg: Record<string, number> = {};
    block.steps.forEach((s, i) => { s.add?.forEach((id) => (add[id] = i)); s.remove?.forEach((id) => (rem[id] = i)); s.change?.forEach((id) => (chg[id] = i)); });
    return { add, rem, chg };
  }, [block]);

  if (!lay) return <div style={{ padding: 24 }}>Laying out…</div>;
  const { step, p } = tl;
  const cur = block.steps[step];
  const phase = (k: number | undefined) => (k === undefined ? 1 : step > k ? 1 : step === k ? win(p, 0, 0.7) : 0);
  const appear = (id: string) => phase(when.add[id]);
  const removal = (id: string) => (when.rem[id] === undefined ? 0 : phase(when.rem[id]));
  const change = (id: string) => (when.chg[id] === undefined ? 0 : phase(when.chg[id]));
  const focusSet = new Set(cur.focus ?? cur.trace ?? []);
  const dim = (id: string) => (focusSet.size === 0 || focusSet.has(id) ? 1 : 0.35);
  // Change marks show once an element's own step has started.
  const isAdded = (id: string) => when.add[id] !== undefined && step >= when.add[id];
  const isRemoved = (id: string) => when.rem[id] !== undefined && step >= when.rem[id];
  const isChanged = (id: string) => when.chg[id] !== undefined && step >= when.chg[id];

  // Request trace: a dot hops along the edges between consecutive trace nodes.
  let dot: [number, number] | null = null;
  if (cur.trace) {
    const hops = cur.trace.slice(1).map((to, i) => {
      const from = cur.trace![i];
      const e = block.edges.find((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from));
      const pts = e && lay.edges[e.id]?.pts;
      return pts && (e!.from === from ? pts : [...pts].reverse());
    }).filter(Boolean) as [number, number][][];
    const f = Math.min(0.9999, p / 0.85) * hops.length;
    const h = Math.floor(f);
    if (p < 0.95 && hops[h]) dot = pointAlong(hops[h], f - h);
  }

  // Camera follows the narration: each step frames what it talks about; the last step shows everything.
  const full = { x: -24, y: -24, w: lay.w + 48, h: lay.h + 48 };
  const frame = (i: number) => {
    if (i < 0 || !follow) return full;
    const s = block.steps[i];
    if (s.trace || i === block.steps.length - 1) return full;
    const own = [...(s.focus ?? []), ...(s.add ?? []), ...(s.remove ?? []), ...(s.change ?? [])];
    // Add context: each edge's two ends, and each node's neighbours that are already on screen.
    const shownBy = (id: string) => block.steps.findIndex((t) => t.add?.includes(id)) <= i;
    const ids = new Set(own);
    for (const e of block.edges) {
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
    let x0 = Math.min(...pts.map((q) => q[0])) - 40, y0 = Math.min(...pts.map((q) => q[1])) - 50;
    let x1 = Math.max(...pts.map((q) => q[0])) + 40, y1 = Math.max(...pts.map((q) => q[1])) + 40;
    // Never zoom in so far that the frame loses its context.
    const minW = Math.min(full.w, 760), minH = Math.min(full.h, 340);
    if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
    if (y1 - y0 < minH) { const c = (y0 + y1) / 2; y0 = c - minH / 2; y1 = c + minH / 2; }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const fa = frame(step - 1), fb = frame(step), k = step === 0 ? 1 : win(p, 0, 0.35);
  const vb = { x: lerp(fa.x, fb.x, k), y: lerp(fa.y, fb.y, k), w: lerp(fa.w, fb.w, k), h: lerp(fa.h, fb.h, k) };
  const sel = block.nodes.find((n) => n.id === selected);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>{form}</b>
        <span style={{ color: '#374151' }}>{block.question}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#6b7280' }}>
          <Legend color={ADDED} label="added" /> <Legend color={CHANGED} label="changed" /> <Legend color={REMOVED} label="removed" dashed />
        </span>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} style={{ flex: 1, minWidth: 0, height: '100%' }} preserveAspectRatio="xMidYMid meet">
          <defs>
            {['#6b7280', ADDED, REMOVED].map((c) => (
              <marker key={c} id={`arrow-${c.slice(1)}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill={c} />
              </marker>
            ))}
          </defs>
          {block.groups.map((g) => {
            const b = lay.groups[g.id];
            const a = appear(g.id);
            if (!b || a === 0) return null;
            return (
              <g key={g.id} opacity={a}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill={g.id === 'server' ? '#faf7ff' : '#f7faff'} stroke={isAdded(g.id) ? ADDED : '#cbd5e1'} strokeDasharray="6 4" strokeWidth={1.2} />
                <text x={b.x + 12} y={b.y + 20} fontSize={12} fontWeight={600} fill="#475569">{g.label}{isAdded(g.id) ? '  · new' : ''}</text>
              </g>
            );
          })}
          {block.edges.map((e) => {
            const g = lay.edges[e.id];
            if (!g) return null;
            const a = appear(e.id), r = removal(e.id);
            if (a === 0) return null;
            const removed = isRemoved(e.id);
            const color = removed ? REMOVED : isAdded(e.id) ? ADDED : '#6b7280';
            // Draw on while appearing; retract while being removed, then stay as a faint ghost.
            const drawn = removed ? Math.max(0.0001, 1 - r) : a;
            const op = (removed ? lerp(1, 0.35, r) : 1) * dim(e.id) * (e.dashed ? a : 1);
            return (
              <g key={e.id} opacity={op}>
                {removed && r > 0.99 && <path d={pathD(g.pts)} fill="none" stroke={REMOVED} strokeWidth={1.4} strokeDasharray="5 5" />}
                <path d={pathD(g.pts)} fill="none" stroke={color} strokeWidth={isAdded(e.id) ? 2 : 1.6} pathLength={1}
                  strokeDasharray={e.dashed ? undefined : '1 1'} strokeDashoffset={e.dashed ? undefined : 1 - drawn}
                  markerEnd={drawn > 0.97 && !(removed && r > 0.99) ? `url(#arrow-${color.slice(1)})` : undefined} />
                {g.label && e.label && (
                  <g opacity={drawn > 0.6 ? 1 : 0}>
                    <rect x={g.label.x - 2} y={g.label.y - 1} width={g.label.w + 4} height={g.label.h + 2} rx={3} fill="#fff" opacity={0.92} />
                    <text x={g.label.x + g.label.w / 2} y={g.label.y + 12} textAnchor="middle" fontSize={11} fill={removed ? REMOVED : '#374151'} textDecoration={removed ? 'line-through' : undefined}>{e.label}</text>
                  </g>
                )}
              </g>
            );
          })}
          {block.nodes.map((n) => {
            const b = lay.nodes[n.id];
            const a = appear(n.id);
            if (!b || a === 0) return null;
            const c = change(n.id);
            const k = KIND[n.kind];
            const added = isAdded(n.id), changed = isChanged(n.id);
            const s = lerp(0.85, 1, a);
            const pulse = (cur.focus?.includes(n.id) || cur.trace?.includes(n.id)) && step === tl.step ? 0.5 + 0.5 * Math.sin(p * Math.PI * 4) : 0;
            const stroke = added ? ADDED : changed ? CHANGED : '#cbd5e1';
            return (
              <g key={n.id} opacity={a * dim(n.id)} transform={`translate(${b.x + b.w / 2},${b.y + b.h / 2}) scale(${s}) translate(${-b.w / 2},${-b.h / 2})`} style={{ cursor: 'pointer' }} onClick={() => setSelected(n.id)}>
                {pulse > 0 && <rect x={-4} y={-4} width={b.w + 8} height={b.h + 8} rx={10} fill="none" stroke={stroke === '#cbd5e1' ? '#3b6fb6' : stroke} strokeWidth={2} opacity={pulse * 0.6} />}
                <rect width={b.w} height={b.h} rx={7} fill={k.fill} stroke={stroke} strokeWidth={added || changed ? 2 : 1} />
                <rect width={5} height={b.h} rx={2} fill={k.bar} />
                <text x={14} y={21} fontSize={13} fontWeight={600} fill="#111827">{n.label}</text>
                {n.subBefore ? (
                  <>
                    <text x={14} y={38} fontSize={11} fontFamily="ui-monospace, monospace" fill="#6b7280" opacity={1 - c}>{n.subBefore}</text>
                    <text x={14} y={38} fontSize={11} fontFamily="ui-monospace, monospace" fill={CHANGED} opacity={c}>{n.sub}</text>
                  </>
                ) : (
                  <text x={14} y={38} fontSize={11} fontFamily="ui-monospace, monospace" fill="#6b7280">{n.sub}</text>
                )}
                {(added || changed) && (
                  <g transform={`translate(${b.w - 9},9)`}>
                    <circle r={8} fill={added ? ADDED : CHANGED} />
                    <text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">{added ? '+' : '~'}</text>
                  </g>
                )}
              </g>
            );
          })}
          {dot && <circle cx={dot[0]} cy={dot[1]} r={7} fill="#2563eb" stroke="#fff" strokeWidth={2} />}
        </svg>
        {sel && (
          <aside style={{ width: 280, borderLeft: '1px solid #e5e7eb', padding: 14, fontSize: 13, overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{sel.label}</b><button onClick={() => setSelected(null)} style={{ border: 0, background: 'none', cursor: 'pointer' }}>✕</button></div>
            <div style={{ fontFamily: 'ui-monospace, monospace', color: '#6b7280', margin: '4px 0 10px' }}>{sel.subBefore ? `${sel.subBefore} → ${sel.sub}` : sel.sub}</div>
            <div style={{ marginBottom: 8 }}>{when.add[sel.id] !== undefined ? 'Added in this PR.' : sel.subBefore ? 'Changed in this PR.' : 'Unchanged by this PR.'}</div>
            <b>Evidence</b>
            <ul style={{ paddingLeft: 18 }}>
              {sel.sources.map((s, i) => (
                <li key={i}><a href={link(s)} target="_blank" rel="noreferrer">{s.path.split('/').slice(-2).join('/')}{s.line ? `:${s.line}` : ''}</a> <span style={{ color: '#6b7280' }}>({s.at}{s.label ? `, ${s.label}` : ''})</span></li>
              ))}
            </ul>
          </aside>
        )}
      </div>
      <Player tl={tl} captions={block.steps.map((s) => s.caption)} extra={
        <label style={{ fontSize: 12, color: '#374151', whiteSpace: 'nowrap' }}><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow narration</label>
      } />
    </div>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span style={{ marginLeft: 10 }}>
      <svg width={18} height={8} style={{ verticalAlign: 'middle' }}><line x1={0} y1={4} x2={18} y2={4} stroke={color} strokeWidth={2} strokeDasharray={dashed ? '4 3' : undefined} /></svg> {label}
    </span>
  );
}

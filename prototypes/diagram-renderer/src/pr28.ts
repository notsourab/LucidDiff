// PROTOTYPE (#3 follow-up). PathwaysAI PR #28 as a changed-neighbourhood model, read from the
// same archify before/after candidates so both renderers draw identical content.
import before from '../archify-pr28/before.json';
import after from '../archify-pr28/after.json';
import type { Mark, NbModel, NEdge, NNode } from './data';

type Comp = { id: string; label: string; sublabel?: string; pos: number[]; size?: number[] };
type Conn = { id: string; from: string; to: string; label?: string };

export function pr28Model(): NbModel {
  const b = new Map((before.components as Comp[]).map((c) => [c.id, c]));
  const a = new Map((after.components as Comp[]).map((c) => [c.id, c]));
  const centre = (c: Comp) => ({ x: c.pos[0] + (c.size?.[0] ?? 150) / 2, y: c.pos[1] + (c.size?.[1] ?? 60) / 2 });
  const nodes: NNode[] = [...new Set([...b.keys(), ...a.keys()])].map((id) => {
    const x = b.get(id), y = a.get(id);
    const c = (y ?? x)!;
    const mark: Mark = !x ? 'added' : !y ? 'removed' : x.sublabel !== y.sublabel || x.label !== y.label ? 'changed' : 'same';
    return {
      id, mark, label: `${c.label} · ${c.sublabel ?? ''}`,
      before: x && centre(x), after: y && centre(y),
      w: c.size?.[0] ?? 150, h: c.size?.[1] ?? 60,
    };
  });
  const key = (c: Conn) => `${c.from}>${c.to}`;
  const be = new Map((before.connections as Conn[]).map((c) => [key(c), c]));
  const ae = new Map((after.connections as Conn[]).map((c) => [key(c), c]));
  const edges: NEdge[] = [...new Set([...be.keys(), ...ae.keys()])].map((k) => {
    const c = (ae.get(k) ?? be.get(k))!;
    return { id: k, source: c.from, target: c.to, label: c.label, mark: !be.has(k) ? 'added' : !ae.has(k) ? 'removed' : 'same' };
  });
  const xs = nodes.flatMap((n) => [n.before, n.after]).filter(Boolean) as { x: number; y: number }[];
  const minX = Math.min(...xs.map((p) => p.x)) - 120, minY = Math.min(...xs.map((p) => p.y)) - 60;
  const maxX = Math.max(...xs.map((p) => p.x)) + 120, maxY = Math.max(...xs.map((p) => p.y)) + 60;
  return { nodes, edges, bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
}

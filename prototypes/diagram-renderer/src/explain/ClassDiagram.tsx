// PROTOTYPE. UML class diagram form: three-compartment boxes, realization (dashed, hollow triangle),
// dependency (dashed, open arrow) and association (solid, open arrow). Parents sit above children.
import type { ClassNode } from './pr28-forms';
import { CLASS_BLOCK } from './pr28-forms';
import { StoryDiagram, LegendLine, MarkLegend, textW, type NodeState } from './StoryDiagram';

const LINE = 15;
const memberText = (m: { vis?: string; text: string }) => (m.vis ? `${m.vis} ${m.text}` : m.text);
const headH = (n: ClassNode) => (n.stereotype ? 42 : 28);
const compH = (count: number) => (count ? count * LINE + 8 : 8);

function size(n: ClassNode) {
  const w = Math.max(textW(n.name, 13) + 10, n.stereotype ? textW(`«${n.stereotype}»`, 11) : 0, ...n.attrs.map((m) => textW(memberText(m), 11, true)), ...n.ops.map((m) => textW(memberText(m), 11, true))) + 24;
  return { w: Math.max(150, w), h: headH(n) + compH(n.attrs.length) + compH(n.ops.length) };
}

function draw(n: ClassNode, s: NodeState) {
  const h0 = headH(n), h1 = h0 + compH(n.attrs.length);
  const isInterface = n.stereotype === 'interface';
  const fill = s.removed ? '#fff5f5' : isInterface ? '#f5f3ff' : n.stereotype?.includes('module') ? '#f8fafc' : n.group === 'errors' ? '#fff' : '#eff6ff';
  const strike = s.removed ? 'line-through' : undefined;
  return (
    <>
      <rect width={s.w} height={s.h} rx={3} fill={fill} stroke={s.stroke} strokeWidth={s.added || s.removed ? 1.8 : 1.1} strokeDasharray={s.removed && s.r > 0.99 ? '5 4' : undefined} />
      {n.stereotype && <text x={s.w / 2} y={16} textAnchor="middle" fontSize={11} fill="#6b7280">«{n.stereotype}»</text>}
      <text x={s.w / 2} y={n.stereotype ? 33 : 19} textAnchor="middle" fontSize={13} fontWeight={700} fontStyle={isInterface ? 'italic' : undefined} fill="#111827" textDecoration={strike}>{n.name}</text>
      <line x1={0} y1={h0} x2={s.w} y2={h0} stroke={s.stroke} strokeWidth={0.8} />
      {n.attrs.map((m, i) => <text key={i} x={10} y={h0 + 15 + i * LINE} fontSize={11} fontFamily="ui-monospace, monospace" fill="#374151" textDecoration={strike}>{memberText(m)}</text>)}
      <line x1={0} y1={h1} x2={s.w} y2={h1} stroke={s.stroke} strokeWidth={0.8} />
      {n.ops.map((m, i) => <text key={i} x={10} y={h1 + 15 + i * LINE} fontSize={11} fontFamily="ui-monospace, monospace" fill="#374151" textDecoration={strike}>{memberText(m)}</text>)}
    </>
  );
}

export function ClassDiagram() {
  return (
    <StoryDiagram form="Class (UML)" block={CLASS_BLOCK} direction="DOWN" size={size} drawNode={draw} title={(n) => n.name}
      legend={<><LegendLine label="implements" dashed head="hollow" /><LegendLine label="depends on" dashed head="open" /><LegendLine label="holds" head="open" /><MarkLegend /></>} />
  );
}

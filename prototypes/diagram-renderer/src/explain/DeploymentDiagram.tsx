// PROTOTYPE. UML deployment diagram form: nodes as 3-D boxes with «stereotypes», network boundaries
// as packages, communication paths labelled with protocol and port. A dot follows a login path.
import type { DeployNode } from './pr-more';
import { PR246 } from './pr-more';
import { StoryDiagram, LegendLine, MarkLegend, textW, type NodeState } from './StoryDiagram';

const D = 10; // depth of the 3-D box

function size(n: DeployNode) {
  return { w: Math.max(textW(n.label, 13) + 6, textW(`«${n.stereotype}»`, 11), textW(n.sub ?? '', 10.5, true)) + 34 + D, h: 70 };
}

function draw(n: DeployNode, s: NodeState) {
  const w = s.w - D, h = s.h - D;
  const fill = s.removed ? '#fff5f5' : n.stereotype.includes('Bastion') ? '#fff7ed' : n.stereotype === 'network' ? '#f8fafc' : n.stereotype === 'device' ? '#f0fdf4' : '#eff6ff';
  const sw = s.added || s.removed ? 1.8 : 1.1;
  const dash = s.removed && s.r > 0.99 ? '5 4' : undefined;
  const strike = s.removed ? 'line-through' : undefined;
  return (
    <>
      <path d={`M0,${D} l${D},${-D} h${w} l${-D},${D} z`} fill="#fff" stroke={s.stroke} strokeWidth={sw} strokeDasharray={dash} />
      <path d={`M${w},${D} l${D},${-D} v${h} l${-D},${D} z`} fill="#e2e8f0" stroke={s.stroke} strokeWidth={sw} strokeDasharray={dash} />
      <rect y={D} width={w} height={h} fill={fill} stroke={s.stroke} strokeWidth={sw} strokeDasharray={dash} />
      <text x={w / 2} y={D + 17} textAnchor="middle" fontSize={11} fill="#6b7280">«{n.stereotype}»</text>
      <text x={w / 2} y={D + 35} textAnchor="middle" fontSize={13} fontWeight={700} fill="#111827" textDecoration={strike}>{n.label}</text>
      {n.sub && <text x={w / 2} y={D + 51} textAnchor="middle" fontSize={10.5} fontFamily="ui-monospace, monospace" fill="#4b5563">{n.sub}</text>}
    </>
  );
}

export function DeploymentDiagram() {
  return (
    <StoryDiagram form="Deployment" block={PR246.block} direction="RIGHT" size={size} drawNode={draw} title={(n) => n.label}
      legend={<><LegendLine label="network path" head="filled" /><MarkLegend /></>} />
  );
}

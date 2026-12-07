// PROTOTYPE. UML activity diagram form: initial and final nodes, actions, decisions with [guards],
// a flow-final for the failure path, and partitions (swimlanes) for who does what. A token walks a run.
import type { ActNode } from './pr-more';
import { PR247 } from './pr-more';
import { StoryDiagram, LegendLine, MarkLegend, textW, REMOVED, type NodeState } from './StoryDiagram';

function size(n: ActNode) {
  if (n.kind === 'initial') return { w: 20, h: 20 };
  if (n.kind === 'final') return { w: 26, h: 26 };
  if (n.kind === 'fail') return { w: textW(n.label, 11.5) + 12, h: 52 };
  if (n.kind === 'decision') return { w: textW(n.label, 11.5) + 56, h: 54 };
  return { w: textW(n.label, 12.5) + 30, h: 40 };
}

function draw(n: ActNode, s: NodeState) {
  const sw = s.added ? 1.9 : 1.2;
  if (n.kind === 'initial') return <circle cx={10} cy={10} r={9} fill="#111827" />;
  if (n.kind === 'final') return <><circle cx={13} cy={13} r={12} fill="#fff" stroke="#111827" strokeWidth={1.5} /><circle cx={13} cy={13} r={7.5} fill="#111827" /></>;
  if (n.kind === 'fail') {
    const cx = s.w / 2;
    return (
      <>
        <circle cx={cx} cy={13} r={12} fill="#fff" stroke={REMOVED} strokeWidth={1.6} />
        <path d={`M${cx - 8},5 L${cx + 8},21 M${cx + 8},5 L${cx - 8},21`} stroke={REMOVED} strokeWidth={1.6} />
        <text x={cx} y={44} textAnchor="middle" fontSize={11.5} fill="#991b1b">{n.label}</text>
      </>
    );
  }
  if (n.kind === 'decision') {
    return (
      <>
        <path d={`M${s.w / 2},0 L${s.w},${s.h / 2} L${s.w / 2},${s.h} L0,${s.h / 2} z`} fill="#fffbeb" stroke={s.stroke} strokeWidth={sw} />
        <text x={s.w / 2} y={s.h / 2 + 4} textAnchor="middle" fontSize={11.5} fill="#111827">{n.label}</text>
      </>
    );
  }
  return (
    <>
      <rect width={s.w} height={s.h} rx={14} fill={s.removed ? '#fff5f5' : '#f0f9ff'} stroke={s.stroke} strokeWidth={sw} />
      <text x={s.w / 2} y={s.h / 2 + 4.5} textAnchor="middle" fontSize={12.5} fill="#111827">{n.label}</text>
    </>
  );
}

export function ActivityDiagram() {
  return (
    <StoryDiagram form="Activity" block={PR247.block} direction="RIGHT" size={size} drawNode={draw} title={(n) => n.label || (n.kind === 'initial' ? 'Start' : 'End')}
      legend={<><LegendLine label="control flow [guard]" head="filled" /><MarkLegend /></>} />
  );
}

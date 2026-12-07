// PROTOTYPE. State diagram form: rounded states, an initial pseudo-state, labelled transitions
// (event [guard] / action) and self-loops. A token walks the happy path.
import type { StateNode } from './pr28-forms';
import { STATE_BLOCK } from './pr28-forms';
import { StoryDiagram, LegendLine, MarkLegend, textW, CHANGED, type NodeState } from './StoryDiagram';

function size(n: StateNode) {
  if (n.kind === 'initial') return { w: 20, h: 20 };
  const w = Math.max(textW(n.label, 13) + 10, textW(n.sub ?? '', 10.5, true), textW(n.subBefore ?? '', 10.5, true)) + 30;
  return { w, h: n.sub ? 52 : 36 };
}

function draw(n: StateNode, s: NodeState) {
  if (n.kind === 'initial') return <circle cx={10} cy={10} r={9} fill="#111827" />;
  const fill = n.kind === 'error' ? '#fef2f2' : '#f0f9ff';
  return (
    <>
      <rect width={s.w} height={s.h} rx={16} fill={fill} stroke={s.stroke} strokeWidth={s.added || s.changed ? 2 : 1.2} />
      <text x={s.w / 2} y={21} textAnchor="middle" fontSize={13} fontWeight={700} fill="#111827">{n.label}</text>
      {n.subBefore ? (
        <>
          <text x={s.w / 2} y={39} textAnchor="middle" fontSize={10.5} fontFamily="ui-monospace, monospace" fill="#6b7280" opacity={1 - s.c}>{n.subBefore}</text>
          <text x={s.w / 2} y={39} textAnchor="middle" fontSize={10.5} fontFamily="ui-monospace, monospace" fill={CHANGED} opacity={s.c}>{n.sub}</text>
        </>
      ) : n.sub && <text x={s.w / 2} y={39} textAnchor="middle" fontSize={10.5} fontFamily="ui-monospace, monospace" fill="#6b7280">{n.sub}</text>}
    </>
  );
}

export function StateDiagram() {
  return (
    <StoryDiagram form="State" block={STATE_BLOCK} direction="RIGHT" size={size} drawNode={draw} title={(n) => n.label || 'Start'}
      legend={<><LegendLine label="event [guard] / action" head="filled" /><MarkLegend /></>} />
  );
}

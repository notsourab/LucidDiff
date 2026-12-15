import type { DiagramNode, MessageStep, StateTransition } from "../shared/codebase-map.js";

interface Props {
  steps: (MessageStep | StateTransition)[];
  nodes: DiagramNode[];
  selected: number | undefined;
  inspect(index: number): void;
}

export function DiagramEvents({ steps, nodes, selected, inspect }: Props) {
  const names = new Map(nodes.map(node => [node.id, node.name]));
  const participants = [...new Set(steps.flatMap(step => "componentId" in step ? [] : [step.from, step.to]))];
  // Prefer compact, individually labelled arrows when lifelines would crowd each other.
  const lanes = participants.length > 1 && participants.length <= 5 && steps.every(step => step.from !== step.to);
  const column = (id: string) => participants.indexOf(id) * 2 + 2;
  return (
    <div className="aw-events" data-lanes={lanes} role="group"
      aria-label={participants.length ? "Message sequence" : "State transitions"}
      style={lanes ? { gridTemplateColumns: `repeat(${participants.length * 2}, minmax(0, 1fr))` } : undefined}>
      {lanes && participants.map(id => (
        <span key={id} className="aw-lifeline" aria-hidden="true"
          style={{ gridColumn: column(id), gridRow: `2 / span ${steps.length}` }} />
      ))}
      {lanes && participants.map((id, i) => (
        <strong key={id} className="aw-participant" style={{ gridColumn: `${2 * i + 1} / span 2` }}>
          {names.get(id)}
        </strong>
      ))}
      {steps.map((step, i) => {
        const state = "componentId" in step;
        const from = state ? step.from : names.get(step.from);
        const to = state ? step.to : names.get(step.to);
        const source = column(step.from);
        const target = column(step.to);
        const title = state ? names.get(step.componentId) : i + 1;
        return (
          <button type="button" key={i} aria-pressed={selected === i} onClick={() => inspect(i)}
            aria-label={`${title}. ${from} → ${to}. ${step.label}`}
            data-reverse={source > target}
            style={lanes ? { gridRow: i + 2, gridColumn: `${Math.min(source, target)} / ${Math.max(source, target)}` } : undefined}>
            <strong>{title}</strong>
            <span className="aw-endpoint">{from}</span>
            <span className="aw-event-label">{step.label}</span>
            <span className="aw-endpoint">{to}</span>
          </button>
        );
      })}
    </div>
  );
}

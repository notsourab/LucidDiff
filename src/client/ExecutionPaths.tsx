import { useState } from "react";
import type { DiagramNode, ExecutionBranch } from "../shared/codebase-map.js";
import "./execution-paths.css";

interface Props {
  branch: ExecutionBranch;
  nodes: DiagramNode[];
  selected: string | undefined;
  inspect(id: string): void;
}

export function ExecutionPaths({ branch, nodes, selected, inspect }: Props) {
  const [active, setActive] = useState<number>();
  const parts = new Map(nodes.map((node) => [node.id, node]));
  const path = active === undefined ? undefined : branch.paths[active];
  const skipped = branch.paths.flatMap((item) => path && item !== path ? item.steps : []);
  const part = (id: string) => {
    const node = parts.get(id)!;
    return (
      <button type="button" key={id} className="execution-part" data-change={node.change}
        aria-pressed={selected === id} onClick={() => inspect(id)}>
        {skipped.includes(id) && <span className="execution-skip">Skipped</span>}
        <span>{node.name}</span>
        {node.change !== "unchanged" && <small>{node.change}</small>}
        {node.values && <span className="execution-value">{node.values.after}</span>}
      </button>
    );
  };
  return (
    <div className="execution" role="group" aria-label="Execution paths after this change">
      <div className="execution-tools">
        <strong>After this PR</strong>
        <button type="button" aria-pressed={!path} onClick={() => setActive(undefined)}>Show both</button>
      </div>
      <div className="execution-root">{part(branch.decision)}</div>
      <div className="execution-fork">
        {branch.paths.map((item, index) => {
          const inactive = !!path && path !== item;
          return (
            <div className="execution-lane" key={item.label} data-inactive={inactive}>
              <button className="execution-choice" type="button" aria-pressed={path === item}
                onClick={() => setActive(path === item ? undefined : index)}>
                {item.label}
              </button>
              <div className="execution-steps">
                {item.steps.map((id) => (
                  <div className="execution-step" key={id}>
                    {part(id)}
                  </div>
                ))}
                {item.stop && (
                  <div className="execution-stop">
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                      <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" />
                      <rect x="4" y="4" width="6" height="6" fill="currentColor" rx="1" />
                    </svg>
                    {item.stop}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {branch.join && <div className="execution-join"><span>Rejoin</span>{part(branch.join)}</div>}
      <span role="status" className="aw-deck__sr">
        {path ? [path.label, path.stop ?? (branch.join && parts.get(branch.join)?.name),
          ...skipped.map((id) => "Skipped " + parts.get(id)?.name)].join(". ") : "Both paths visible"}
      </span>
    </div>
  );
}

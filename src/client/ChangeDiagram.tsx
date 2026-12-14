import { useState, type ReactNode } from "react";
import type { DiagramView } from "../shared/codebase-map.js";
import { DiagramSlide } from "./DiagramSlide.js";

interface ChangeDiagramProps {
  diagram: DiagramView;
  repo?: string;
  renderClaim?: (id: string) => ReactNode;
}

export function ChangeDiagram({ diagram, repo, renderClaim }: ChangeDiagramProps) {
  const [phase, setPhase] = useState<"before" | "after">("before");
  const [selected, setSelected] = useState<string | undefined>();
  const node = diagram.nodes.find(({ id }) => id === selected);
  const edge = diagram.edges.find(({ id }) => id === selected);
  const element = node ?? edge;
  const name = node?.name ?? edge?.label ?? (edge ? edge.kind.replace(/-/g, " ") : undefined);
  const references = phase === "after" && node?.afterReferences ? node.afterReferences : element?.references ?? [];

  return (
    <section className="aw-diagram" aria-label={diagram.question}>
      <p className="aw-diagram__question">{diagram.question}</p>
      <DiagramSlide slide={diagram} phase={phase} selectedId={selected} onSelect={setSelected} />
      <div className="aw-diagram__controls">
        <ul className="aw-diagram__legend" aria-label="Change marks">
          <li data-mark="added">Added</li>
          <li data-mark="removed">Removed</li>
          <li data-mark="changed">Changed</li>
        </ul>
        <button type="button" onClick={() => setPhase(phase === "before" ? "after" : "before")}>
          {phase === "before" ? "Show after" : "Show before"}
        </button>
      </div>
      {element && <section className="aw-diagram__detail" aria-label="Diagram evidence">
        <h3>{name}</h3>
        {element.claimIds.map((id) => <div key={id}>{renderClaim?.(id)}</div>)}
        {references.length > 0 && <ul>{references.map(({ commit, file, startLine, endLine }, index) => {
          const label = `${file}:${startLine}–${endLine}`;
          const path = file.split("/").map(encodeURIComponent).join("/");
          return <li key={index}>{repo
            ? <a href={`https://github.com/${repo}/blob/${commit}/${path}#L${startLine}-L${endLine}`} target="_blank" rel="noreferrer">{label}</a>
            : label}</li>;
        })}</ul>}
      </section>}
    </section>
  );
}

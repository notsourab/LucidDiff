import { useState, type ReactNode } from "react";
import type { DiagramView } from "../shared/codebase-map.js";
import type { CodeReference } from "../shared/explanation.js";
import { DiagramSlide, edgeLabel } from "./DiagramSlide.js";

interface ChangeDiagramProps {
  diagram: DiagramView;
  repo?: string;
  renderClaim: (id: string) => ReactNode;
  renderSource: (ref: CodeReference) => ReactNode;
}

export function ChangeDiagram({ diagram, repo, renderClaim, renderSource }: ChangeDiagramProps) {
  const [phase, setPhase] = useState<"before" | "after">("before");
  const [selected, setSelected] = useState<string | undefined>();
  const node = diagram.nodes.find(({ id }) => id === selected);
  const edge = diagram.edges.find(({ id }) => id === selected);
  const element = node ?? edge;
  const name = node?.name ?? (edge ? edgeLabel(edge, phase) : undefined);
  const references =
    phase === "after" && element?.afterReferences ? element.afterReferences : (element?.references ?? []);
  const sourcePhase =
    element?.change === "added"
      ? "after"
      : element?.change === "removed"
        ? "before"
        : element?.afterReferences
          ? phase
          : undefined;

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
      {element && (
        <section className="aw-diagram__detail" aria-label="Diagram evidence">
          <div className="list-heading">
            <h3>{name}</h3>
            {node?.openWikiUrl && (
              <a href={node.openWikiUrl} target="_blank" rel="noreferrer">
                OpenWiki ↗
              </a>
            )}
          </div>
          {element.claimIds.map((id) => (
            <p key={id}>{renderClaim(id)}</p>
          ))}
          {references.length > 0 && (
            <p className="meta">
              {sourcePhase === "after"
                ? "After · source code"
                : sourcePhase === "before"
                  ? "Before · source code"
                  : "Supporting code"}
            </p>
          )}
          {references.map((ref) => {
            const { commit, file, startLine, endLine } = ref;
            const path = file.split("/").map(encodeURIComponent).join("/");
            return (
              <div key={JSON.stringify([commit, file, startLine, endLine])}>
                {renderSource(ref)}
                {repo && (
                  <a
                    className="meta"
                    href={`https://github.com/${repo}/blob/${commit}/${path}#L${startLine}-L${endLine}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open lines on GitHub ↗
                  </a>
                )}
              </div>
            );
          })}
        </section>
      )}
    </section>
  );
}

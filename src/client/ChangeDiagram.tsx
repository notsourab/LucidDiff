import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DiagramView, DiagramEdge } from "../shared/codebase-map.js";
import type { CodeReference } from "../shared/explanation.js";
import { actionPhase, diagramCaption, edgeLabel, singleValueChange, stepLabel } from "./diagram-caption.js";
import { DiagramEvents } from "./DiagramEvents.js";
import { ExecutionPaths } from "./ExecutionPaths.js";
import { DiagramSlide, isAbsent } from "./DiagramSlide.js";

interface ChangeDiagramProps {
  slides: DiagramView[];
  repo: string;
  renderClaim: (id: string) => ReactNode;
  claimEvidence: (claimId: string) => CodeReference[];
  renderSource: (ref: CodeReference) => ReactNode;
}

type Phase = "before" | "after";
type Frame = { diagram: DiagramView; phase: Phase; action?: DiagramEdge };

function presentation(slides: DiagramView[]) {
  const frames: Frame[] = [];
  for (const diagram of slides) {
    frames.push({ diagram, phase: diagram.documented ? "after" : "before" });
    const byId = new Map(diagram.edges.map((edge) => [edge.id, edge]));
    const ids = diagram.actionOrder ?? [...byId.keys()];
    let current: Phase = "before";
    for (const id of ids) {
      const action = byId.get(id);
      if (!action) continue;
      const phase: Phase = diagram.documented ? "after" : actionPhase(action, current);
      if (phase === "after") current = phase;
      frames.push({ diagram, phase, action });
    }
    if (!diagram.documented) frames.push({ diagram, phase: "after" });
  }
  return frames;
}

export function ChangeDiagram({ slides, repo, renderClaim, claimEvidence, renderSource }: ChangeDiagramProps) {
  const deck = useRef<HTMLElement>(null);
  const [compareMode, setCompare] = useState(false);
  const [index, setIndex] = useState(0);
  const [selection, select] = useState<{ id: string; phase: Phase }>();
  const frames = presentation(slides);
  const { diagram, phase, action } = frames[index]!;
  const [view, setView] = useState("overview");
  const [stepIndex, inspectStep] = useState<number>();
  const paths = view === "paths";
  const overview = view === "overview";
  const steps = view === "sequence" ? diagram.sequence : view === "states" ? diagram.transitions : undefined;
  const step = stepIndex === undefined ? undefined : steps?.[stepIndex];
  function choose(next: string) {
    select(undefined);
    inspectStep(undefined);
    setView(next);
  }
  const compare = compareMode && overview && !diagram.documented;
  const firstLabel = diagram.documented ? "Overview" : "Before";
  const lastLabel = diagram.documented ? "Last step" : "After";
  const move = (next: number) => {
    if (!frames[next]) return;
    if (frames[next].diagram !== diagram || !overview) choose("overview");
    setIndex(next);
  };
  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (!overview || !deck.current || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
        return;
      if (!(event.target instanceof Element) || event.target.closest("input,textarea,select,[contenteditable],summary"))
        return;
      const modal = document.querySelector("dialog[open]");
      if (modal && !modal.contains(deck.current)) return;
      if (!deck.current.contains(event.target)) {
        const bounds = deck.current.getBoundingClientRect();
        if (bounds.bottom < 0 || bounds.top > window.innerHeight || event.target.closest("a,details,[role=tablist]"))
          return;
      }
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      move(index + (event.key === "ArrowRight" ? 1 : -1));
    }
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  });
  const selected = selection?.id;
  const shownPhase = !overview ? "after" : compare && selection ? selection.phase : phase;
  const node = diagram.nodes.find((n) => n.id === selected);
  const edge = diagram.edges.find((e) => e.id === selected);
  const picked = node ?? edge;
  const element = picked && !isAbsent(picked.change, shownPhase) ? picked : undefined;
  const name = step?.label ?? node?.name ?? (edge ? edgeLabel(edge, shownPhase) : undefined);
  const decision = paths && diagram.branch?.decision === selected ? diagram.branch : undefined;
  const claimIds = step ? [step.claimId] : decision
    ? [...new Set(decision.paths.map(path => path.claimId))]
    : element?.claimIds ?? [];
  const references = step || decision
    ? [...new Map(claimIds.flatMap(claimEvidence)
        .map((ref) => [JSON.stringify(ref), ref])).values()]
    : (shownPhase === "after" || element?.change === "added") && element?.change !== "removed" && element?.afterReferences
      ? element.afterReferences
      : (element?.references ?? []);
  const sourcePhase = step || decision ? undefined :
    element?.change === "added"
      ? "after"
      : element?.change === "removed"
        ? "before"
        : element?.afterReferences
          ? shownPhase
          : undefined;
  const title = diagram.documented
    ? "Documented workflow"
    : diagram.fileOverview
      ? "Changed files"
      : { "application-code": "Architecture", infrastructure: "Deployment", "data-flow": "Data flow" }[diagram.kind];
  const stepTitle = action && !diagram.documented ? stepLabel(action) : undefined;
  const caption = (p: Phase) => diagramCaption(diagram, p, action);
  const preview = overview && !compare && !action && phase === "before" && singleValueChange(diagram);
  const choices: [string, string][] = [["overview", title]];
  if (diagram.branch) choices.push(["paths", "Execution paths"]);
  if (diagram.sequence) choices.push(["sequence", "Sequence"]);
  if (diagram.transitions) choices.push(["states", "State transitions"]);
  const start = frames.findIndex((frame) => frame.diagram === diagram);
  const end = frames.findLastIndex((frame) => frame.diagram === diagram);
  const show = (p: Phase) => (
    <DiagramSlide
      slide={diagram}
      phase={p}
      selectedId={selected}
      focusEdge={action}
      stepTitle={compare ? undefined : stepTitle}
      caption={diagramCaption(diagram, p, action, compare)}
      onSelect={(id) => select({ id, phase: p })}
    />
  );
  return (
    <section
      ref={deck}
      tabIndex={0}
      className="aw-diagram"
      aria-label="Visual explanation"
      aria-roledescription={overview ? "slideshow" : undefined}
    >
      <div className="aw-deck">
        {slides.length > 1 && (
          <select className="aw-slide-picker" aria-label="Review question" value={slides.indexOf(diagram)}
            onChange={event => move(frames.findIndex(frame => frame.diagram === slides[Number(event.target.value)]))}>
            {slides.map((slide, i) => <option key={i} value={i}>{slide.levelName} · {slide.question}</option>)}
          </select>
        )}
        {choices.length > 1 && (
          <div className="aw-deck__mode aw-perspectives" role="group" aria-label="Diagram perspective"
            onKeyDown={event => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
              const index = buttons.findIndex(button => button === event.target);
              const next = buttons.at((index + (event.key === "ArrowRight" ? 1 : -1)) % buttons.length);
              next?.focus();
              next?.click();
            }}>
            {choices.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => choose(key)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="aw-deck__head">
          <div className="aw-deck__prompt">
            <h3 className="aw-diagram__question">{diagram.question}</h3>
            {preview && <div className="aw-delta">{preview}</div>}
          </div>
          {overview && (diagram.documented ? (
            <span className="workflow-label">Documented workflow</span>
          ) : (
            <div className="aw-deck__mode" role="group" aria-label="Diagram layout">
              <button type="button" aria-pressed={!compare} onClick={() => setCompare(false)}>Slideshow</button>
              <button type="button" aria-pressed={compare} onClick={() => setCompare(true)}>Side by side</button>
            </div>
          ))}
        </div>
        <div
          className="aw-deck__stage"
          data-compare={compare}
          data-active={action ? "action" : phase}
          key={slides.indexOf(diagram)}
        >
          {steps ? (
            <DiagramEvents steps={steps} nodes={diagram.nodes} selected={stepIndex} inspect={inspectStep} />
          ) : paths && diagram.branch ? (
            <ExecutionPaths branch={diagram.branch} nodes={diagram.nodes} selected={selected}
              inspect={(id) => select({ id, phase: "after" })} />
          ) : show(compare ? "before" : phase)}
          {compare && show("after")}
        </div>
        {overview && <div className="aw-deck__footer">
          <div className="aw-route" role="group" aria-label="Jump within this diagram">
            <button type="button" onClick={() => move(start)} aria-current={index === start ? "step" : undefined}>
              {firstLabel}
            </button>
            <div className="aw-route__rail">
              {end - start <= 8 ? (
                frames.slice(start, end + 1).map((step, i) => {
                  const label = step.action
                    ? diagramCaption(diagram, step.phase, step.action) ?? edgeLabel(step.action, step.phase)
                    : i === 0 ? firstLabel : step.phase === "before" ? "Before" : lastLabel;
                  return (
                    <button
                      type="button"
                      key={i}
                      aria-label={`Step ${start + i + 1}, ${label}`}
                      title={label}
                      aria-current={index === start + i ? "step" : undefined}
                      data-complete={start + i < index}
                      onClick={() => move(start + i)}
                    />
                  );
                })
              ) : (
                <progress aria-label="Diagram progress" value={index - start + 1} max={end - start + 1} />
              )}
            </div>
            <button type="button" onClick={() => move(end)} aria-current={index === end ? "step" : undefined}>
              {lastLabel}
            </button>
          </div>
          <div className="aw-deck__nav">
            <button
              type="button"
              aria-label="Previous step"
              title="Previous step (←)"
              disabled={index === 0}
              onClick={() => move(index - 1)}
            >
              ←
            </button>
            <span aria-live="polite" aria-atomic="true">
              {index + 1} of {frames.length}
              <span className="aw-deck__sr">
                {" "}
                · {diagram.documented ? "Documented workflow" : compare ? "Side by side" : stepTitle ?? phase} ·{" "}
                {caption(phase) ?? diagram.question}
              </span>
            </span>
            <button
              type="button"
              aria-label="Next step"
              title="Next step (→)"
              disabled={index === frames.length - 1}
              onClick={() => move(index + 1)}
            >
              →
            </button>
          </div>
        </div>}
      </div>
      {!element && !step && (
        <div className="aw-figure-caption">
          <span>
            {choices.find(([key]) => key === view)?.[1]}
            {title !== diagram.levelName && " / " + diagram.levelName}
          </span>
          <span>
            {steps ? "Select an event to inspect the code" : paths ? "Select a path to trace it or a component to inspect code" : diagram.documented
              ? "Select a step or participant to read the documentation"
              : diagram.fileOverview
                ? "Select a file to inspect its citations"
                : diagram.edges.length
                  ? "Select a component or arrow to inspect the code"
                  : "Select a component to inspect the code"}
          </span>
        </div>
      )}
      {(element || step) && (
        <section className="aw-diagram__detail" aria-label="Diagram evidence">
          <div className="list-heading">
            <h3>{name}</h3>
            <button type="button" aria-label="Close diagram evidence" onClick={() => choose(view)}>
              ×
            </button>
            {node?.openWikiUrl && (
              <a href={node.openWikiUrl} target="_blank" rel="noreferrer">
                OpenWiki ↗
              </a>
            )}
          </div>
          {diagram.fileOverview && !references.length && (
            <p className="meta">
              {!element?.claimIds.length ? "No claims cite this file." : "No cited lines in this state."}
            </p>
          )}
          {claimIds.map((id) => (
            <p key={id}>{renderClaim(id)}</p>
          ))}
          {references.length > 0 && (
            <p className="meta">
              {diagram.documented
                ? "Supporting documentation"
                : sourcePhase === "after"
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

import { useId, useRef, useLayoutEffect, useState } from "react";
import type { ChangeMark, DiagramEdge, DiagramNode, DiagramView } from "../shared/codebase-map.js";
import "./diagram-slide.css";

interface DiagramSlideProps {
  slide: DiagramView;
  phase: "map" | "before" | "after";
  focusEdge?: DiagramEdge | undefined;
  caption?: string | null;
  selectedId?: string | undefined;
  onSelect(id: string): void;
}

const FORM_LABELS = {
  "application-code": "Architecture",
  infrastructure: "Deployment",
  "data-flow": "Data flow",
} as const;
const MARK_LABELS = { added: "Added", removed: "Removed", changed: "Changed", unchanged: "" } as const;
const TYPE_LABELS = {
  "application-code": "Application",
  infrastructure: "Infrastructure",
  "data-flow": "Data",
} as const;
const EDGE_LABELS = {
  calls: "calls",
  "depends-on": "depends on",
  deploys: "deploys",
  reads: "reads",
  writes: "writes",
  "flows-to": "flows to",
} as const;

export function edgeLabel(edge: DiagramEdge, phase: DiagramSlideProps["phase"]) {
  return phase === "before" && edge.beforeLabel ? edge.beforeLabel : (edge.label ?? EDGE_LABELS[edge.kind]);
}

const WIDTH = 945;
const NODE_WIDTH = 208;
const NODE_HEIGHT = 82;
const COLUMN_GAP = 26;
const ROW_GAP = 32;
const COMPACT_HEIGHT = 64;
const NARROW_HEIGHT = 104;
function cardHeightFor(position: Position) {
  return position.narrow ? NARROW_HEIGHT : position.compact ? COMPACT_HEIGHT : NODE_HEIGHT;
}
const COMPACT_GAP = 26;
const MARGIN = 18;

interface Position {
  x: number;
  y: number;
  compact?: boolean;
  narrow?: boolean;
}

export function DiagramSlide({ slide, phase, selectedId, onSelect, focusEdge, caption }: DiagramSlideProps) {
  const arrowId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"wide" | "compact" | "narrow">("wide");
  const compact = mode !== "wide";
  const narrow = mode === "narrow";
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || phase === "map" || slide.fileOverview) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const threshold = slide.kind === "application-code" || slide.nodes.length > 2 ? 680 : 460;
      const width = entry.contentRect.width;
      setMode(width < 225 ? "narrow" : width < threshold ? "compact" : "wide");
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [slide.kind, slide.fileOverview, slide.nodes.length, phase]);
  useLayoutEffect(() => {
    const container = viewport.current?.querySelector(".aw-slide__viewport");
    const target = container?.querySelector(".aw-slide__node[data-target=true]")?.getBoundingClientRect();
    if (!container || !target) return;
    const bounds = container.getBoundingClientRect();
    if (target.bottom > bounds.bottom || target.top < bounds.top)
      container.scrollTop += target.top - bounds.top - (bounds.height - target.height) / 2;
  }, [focusEdge, mode]);
  const { positions, labels, height } = layout(slide, compact, narrow);
  const left =
    phase === "map"
      ? 0
      : Math.max(0, Math.min((WIDTH - NODE_WIDTH) / 2, ...[...positions.values()].map((p) => p.x)) - 32);
  const width = WIDTH - 2 * left - (narrow ? 26 : 0);
  // Share coordinates, never the set of visible components or connections.
  const nodes = new Map(slide.nodes.filter((node) => !isAbsent(node.change, phase)).map((node) => [node.id, node]));
  const activeEdge =
    focusEdge && nodes.has(focusEdge.sourceId) && nodes.has(focusEdge.targetId) && !isAbsent(focusEdge.change, phase)
      ? focusEdge
      : undefined;
  // Keep every node anchored across steps, but avoid unused margins in short diagrams.
  const top =
    !compact &&
    slide.kind === "application-code" &&
    phase !== "map" &&
    !slide.edges.some((e) => {
      const a = positions.get(e.sourceId),
        b = positions.get(e.targetId);
      return a && b && a.y === b.y && Math.abs(a.x - b.x) > 400;
    })
      ? 18
      : 0;
  const phaseLabel = slide.documented
    ? focusEdge
      ? "Step"
      : "Overview"
    : phase === "map"
      ? "Base branch"
      : phase === "before"
        ? "Before"
        : "After";

  return (
    <div className="aw-slide" ref={viewport} data-phase={phase}>
      <header className="aw-slide__header">
        {phase === "map" && (
          <div className="aw-slide__title">
            {FORM_LABELS[slide.kind]} <span>{slide.levelName}</span>
          </div>
        )}
        <span className="aw-slide__phase">{phaseLabel}</span>
        {slide.documented && activeEdge ? (
          <button type="button" className="aw-slide__caption workflow-action" onClick={() => onSelect(activeEdge.id)}>
            {nodes.get(activeEdge.sourceId)?.name} → {nodes.get(activeEdge.targetId)?.name} · {caption}
          </button>
        ) : slide.documented ? (
          <span className="aw-slide__caption">
            These steps come from the documentation. Runtime behavior is unverified.
          </span>
        ) : (
          caption && <span className="aw-slide__caption">{caption}</span>
        )}
      </header>
      {slide.fileOverview ? (
        <div className="aw-files">
          {slide.nodes.map((node) => {
            const ghost = isAbsent(node.change, phase);
            const path = phase === "before" ? (node.previousPath ?? node.name) : node.name;
            const stats = node.fileStats;
            return (
              <button
                type="button"
                key={node.id}
                aria-pressed={selectedId === node.id}
                disabled={ghost}
                onClick={() => onSelect(node.id)}
              >
                <strong>{path}</strong>
                <span>{ghost ? "Absent" : phase === "before" ? "Base branch" : MARK_LABELS[node.change]}</span>
                {!ghost && stats && phase === "after" && (
                  <span className="aw-files__stats">
                    +{stats.additions} −{stats.deletions}
                  </span>
                )}
                {!node.claimIds.length && <span>Unexplained</span>}
              </button>
            );
          })}
        </div>
      ) : nodes.size === 0 ? (
        <p className="aw-slide__empty">
          {phase === "before"
            ? "These components are introduced by this PR."
            : "These components were removed by this PR."}
        </p>
      ) : (
        <div className="aw-slide__viewport">
          <svg
            className="aw-slide__drawing"
            data-focused={!!activeEdge}
            data-short={!compact && height <= 360 && phase !== "map"}
            data-compact={compact}
            style={phase === "map" ? undefined : { maxWidth: width * (compact ? 0.94 : 1.18) }}
            viewBox={`${left} ${top} ${width} ${height - top}`}
            aria-label={`${phaseLabel} · ${slide.documented ? "Documented workflow" : FORM_LABELS[slide.kind]} of ${slide.levelName}`}
          >
            <defs>
              <marker id={arrowId} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="context-stroke" />
              </marker>
            </defs>
            {labels
              .filter(({ x }) => [...nodes.keys()].some((id) => positions.get(id)?.x === x))
              .map(({ label, x, width }) => (
                <g className="aw-slide__lane" key={label}>
                  <rect x={x - 8} y={12} width={width + 16} height={height - 24} rx="14" />
                  <text x={x + 9} y="37">
                    {label}
                  </text>
                </g>
              ))}
            {slide.edges.map((edge, index) => {
              if (isAbsent(edge.change, phase) || !nodes.has(edge.sourceId) || !nodes.has(edge.targetId)) return null;
              const from = positions.get(edge.sourceId);
              const to = positions.get(edge.targetId);
              if (!from || !to) return null;
              const title = [
                nodes.get(edge.sourceId)?.name,
                edgeLabel(edge, phase),
                nodes.get(edge.targetId)?.name,
              ].join(" ");
              return (
                <SlideEdge
                  key={edge.id}
                  edge={edge}
                  phase={phase}
                  from={from}
                  to={to}
                  arrowId={arrowId}
                  index={index}
                  focused={activeEdge?.id === edge.id}
                  selected={selectedId === edge.id}
                  onSelect={onSelect}
                  title={title}
                />
              );
            })}
            {[...nodes.values()].map((node) => {
              const position = positions.get(node.id);
              return (
                position && (
                  <SlideNode
                    key={node.id}
                    node={node}
                    typeLabel={slide.documented ? "Participant" : TYPE_LABELS[node.kind]}
                    phase={phase}
                    position={position}
                    target={activeEdge?.targetId === node.id}
                    focused={activeEdge?.sourceId === node.id || activeEdge?.targetId === node.id}
                    selected={selectedId === node.id}
                    onSelect={onSelect}
                  />
                )
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

function activation(id: string, onSelect: (id: string) => void) {
  return {
    onClick: () => onSelect(id),
    onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect(id);
      }
    },
  };
}

function SlideNode({
  node,
  typeLabel,
  target,
  phase,
  position,
  selected,
  focused,
  onSelect,
}: {
  node: DiagramNode;
  typeLabel: string;
  target: boolean;
  phase: DiagramSlideProps["phase"];
  position: Position;
  selected: boolean;
  focused: boolean;
  onSelect: DiagramSlideProps["onSelect"];
}) {
  const value = phase === "map" ? undefined : node.values?.[phase];
  const lines = labelLines(node.name);
  const names = value ? [lines.length > 1 ? lines[0] + "…" : node.name, value] : lines;
  const mark = phase === "before" && node.change === "changed" ? "Original" : MARK_LABELS[node.change];
  return (
    <g
      transform={`translate(${position.x} ${position.y})`}
      role="button"
      tabIndex={0}
      className="aw-slide__node"
      data-phase={phase}
      data-target={target}
      data-mark={node.change}
      data-focus={focused}
      data-selected={selected}
      aria-label={[node.name, value, typeLabel, mark].filter(Boolean).join(", ")}
      aria-pressed={selected}
      {...activation(node.id, onSelect)}
    >
      <title>
        {node.name}
        {mark ? ` (${mark.toLowerCase()})` : ""}
      </title>
      <rect
        className="aw-slide__card"
        x={0}
        y={0}
        width={NODE_WIDTH}
        height={cardHeightFor(position)}
        rx={node.kind === "data-flow" ? 18 : 10}
      />
      {position.narrow ? (
        <foreignObject width={NODE_WIDTH} height={NARROW_HEIGHT} pointerEvents="none">
          <div className="compact-label">
            {mark && <span>{mark}</span>}
            <strong>{node.name}</strong>
            {value && <span>{value}</span>}
          </div>
        </foreignObject>
      ) : (
        <>
          <g className="aw-slide__node-content">
            <text className="aw-slide__type" x="13" y={position.compact ? 17 : 21}>
              {typeLabel}
            </text>
            <text className="aw-slide__name" x="13" y={position.compact ? (names.length > 1 ? 37 : 43) : 46}>
              {names.map((name, index) => (
                <tspan key={index} x="13" dy={index * 16}>
                  {name}
                </tspan>
              ))}
            </text>
          </g>
          {mark && (
            <text className="aw-slide__mark" x={NODE_WIDTH - 12} y={position.compact ? 17 : 21} textAnchor="end">
              {mark}
            </text>
          )}
        </>
      )}
    </g>
  );
}

function SlideEdge({
  edge,
  phase,
  from,
  to,
  arrowId,
  index,
  selected,
  focused,
  onSelect,
  title,
}: {
  edge: DiagramEdge;
  phase: DiagramSlideProps["phase"];
  from: Position;
  to: Position;
  arrowId: string;
  index: number;
  selected: boolean;
  focused: boolean;
  onSelect: DiagramSlideProps["onSelect"];
  title: string;
}) {
  const d = edgePath(from, to, index);
  return (
    <g
      className="aw-slide__edge"
      data-mark={edge.change}
      data-phase={phase}
      data-focus={focused}
      data-selected={selected}
      role="button"
      tabIndex={0}
      aria-label={[title, phase === "before" && edge.change === "changed" ? "Original" : MARK_LABELS[edge.change]]
        .filter(Boolean)
        .join(", ")}
      aria-pressed={selected}
      {...activation(edge.id, onSelect)}
    >
      <title>{title}</title>
      <path className="aw-slide__edge-target" d={d} />
      <path className="aw-slide__connector" d={d} markerEnd={`url(#${arrowId})`} />
    </g>
  );
}

export function isAbsent(change: ChangeMark, phase: DiagramSlideProps["phase"]) {
  return (phase === "before" && change === "added") || (phase === "after" && change === "removed");
}

function labelLines(label: string) {
  if (label.length <= 24) return [label];
  const split = label.slice(0, 25).lastIndexOf(" ");
  const index = split > 6 ? split : 24;
  const rest = label.slice(index).trimStart();
  return [label.slice(0, index), rest.length > 24 ? `${rest.slice(0, 23)}…` : rest];
}

function workflowLayer(edges: DiagramEdge[], pending: Set<string>) {
  const next = new Set<string>();
  for (const { sourceId, targetId } of edges) {
    if (!pending.has(sourceId) && pending.has(targetId)) next.add(targetId);
    if (!pending.has(targetId) && pending.has(sourceId)) next.add(sourceId);
  }
  if (next.size) return [...next];
  const first = edges.find((edge) => pending.has(edge.sourceId));
  return first ? [first.sourceId] : [];
}

function layout(slide: DiagramView, compact: boolean, narrow: boolean) {
  const positions = new Map<string, Position>();
  const labels: { label: string; x: number; width: number }[] = [];
  const ordered = [...slide.nodes].sort((a, b) => a.id.localeCompare(b.id));
  const columns = slide.kind === "application-code" ? 4 : 3;
  let rows = 1;
  if (slide.kind === "application-code") {
    // Lay out a directed path from left to right. Both phases share the same
    // topology, including the places held for additions and removals.
    const pending = new Set(ordered.map((node) => node.id));
    const layers: string[][] = [];
    while (pending.size) {
      // Return trips are common in documented workflows. Keep participants one
      // hop apart so arrows never have to jump over an intermediate column.
      const sources = slide.documented
        ? workflowLayer(slide.edges, pending)
        : [...pending].filter((id) => !slide.edges.some((edge) => edge.targetId === id && pending.has(edge.sourceId)));
      // Break a cycle deterministically so the other branches remain readable.
      if (!sources.length) sources.push([...pending][0]!);
      layers.push(sources);
      sources.forEach((id) => pending.delete(id));
    }
    if (layers.length > 1 && layers.length <= columns && layers.every((layer) => layer.length <= 6)) {
      rows = Math.max(...layers.map((layer) => layer.length));
      layers.forEach((layer, column) => {
        layer.forEach((id, row) =>
          positions.set(id, {
            x: MARGIN + (column * (WIDTH - 2 * MARGIN - NODE_WIDTH)) / (layers.length - 1),
            y: 31 + (row + (rows - layer.length) / 2) * (NODE_HEIGHT + ROW_GAP),
          }),
        );
      });
    } else {
      const ids = layers.flat();
      rows = Math.max(1, Math.ceil(ids.length / columns));
      ids.forEach((id, index) => {
        const count = Math.min(columns, ids.length - Math.floor(index / columns) * columns);
        positions.set(id, {
          x:
            (WIDTH - count * NODE_WIDTH - (count - 1) * COLUMN_GAP) / 2 + (index % columns) * (NODE_WIDTH + COLUMN_GAP),
          y: 31 + Math.floor(index / columns) * (NODE_HEIGHT + ROW_GAP),
        });
      });
    }
  } else {
    const buckets: DiagramNode[][] = [[], [], []];
    const laneLabels =
      slide.kind === "infrastructure"
        ? ["Inputs", "Resources", "Consumers"]
        : ["Sources", "Processing", "Destinations"];
    const outgoing = new Set(slide.edges.map(({ sourceId }) => sourceId));
    const incoming = new Set(slide.edges.map(({ targetId }) => targetId));
    for (const node of ordered) {
      const isResource = node.kind === "infrastructure" && (!outgoing.has(node.id) || incoming.has(node.id));
      const lane =
        slide.kind === "infrastructure" && isResource
          ? 1
          : slide.kind === "infrastructure" && outgoing.has(node.id)
            ? 2
            : outgoing.has(node.id) && !incoming.has(node.id)
              ? 0
              : incoming.has(node.id) && !outgoing.has(node.id)
                ? 2
                : 1;
      buckets[lane]!.push(node);
    }
    const occupied = buckets.filter((bucket) => bucket.length).length;
    let nextX = (WIDTH - NODE_WIDTH - (occupied - 1) * 300) / 2;
    buckets.forEach((bucket, index) => {
      if (!bucket.length) return;
      const x = nextX;
      nextX += 300;
      labels.push({ label: laneLabels[index]!, x, width: NODE_WIDTH });
      bucket.forEach((node, row) => positions.set(node.id, { x, y: 54 + row * (NODE_HEIGHT + ROW_GAP) }));
      rows = Math.max(rows, bucket.length);
    });
  }
  if (compact) {
    const vertical = [...positions].sort(([, a], [, b]) => a.x - b.x || a.y - b.y);
    const stride = (narrow ? NARROW_HEIGHT : COMPACT_HEIGHT) + COMPACT_GAP;
    vertical.forEach(([id], i) =>
      positions.set(id, { compact: true, narrow, x: (WIDTH - NODE_WIDTH) / 2, y: COMPACT_GAP / 2 + i * stride }),
    );
    return { positions, labels: [], height: Math.max(1, vertical.length) * stride };
  }
  return { positions, labels, height: (slide.kind === "application-code" ? 16 : 48) + rows * (NODE_HEIGHT + ROW_GAP) };
}

function edgePath(from: Position, to: Position, index: number) {
  const cardHeight = cardHeightFor(from);
  const offset = ((index % 5) - 2) * 4;
  if (from.y === to.y && Math.abs(to.x - from.x) > 400) {
    const lane = from.y - 17 + offset;
    return `M ${from.x + NODE_WIDTH / 2 + offset} ${from.y} V ${lane} H ${to.x + NODE_WIDTH / 2 + offset} V ${to.y - 3}`;
  }
  if (from.x === to.x && Math.abs(to.y - from.y) > cardHeight + ROW_GAP) {
    const lane = from.x - (from.compact ? 20 + offset : 11 + offset / 2);
    return `M ${from.x} ${from.y + cardHeight / 2} H ${lane} V ${to.y + cardHeight / 2} H ${to.x - 3}`;
  }
  if (from.x === to.x) {
    const up = from.y > to.y;
    const x = from.x + NODE_WIDTH / 2 + offset;
    const y1 = from.y + (up ? 0 : cardHeight);
    const y2 = to.y + (up ? cardHeight + 3 : -3);
    return `M ${x} ${y1} V ${y2}`;
  }
  const forward = from.x < to.x;
  const x1 = from.x + (forward ? NODE_WIDTH : 0);
  const x2 = to.x + (forward ? -3 : NODE_WIDTH + 3);
  const y1 = from.y + cardHeight / 2 + offset;
  const y2 = to.y + cardHeight / 2 + offset;
  const midpoint = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${midpoint} ${y1}, ${midpoint} ${y2}, ${x2} ${y2}`;
}

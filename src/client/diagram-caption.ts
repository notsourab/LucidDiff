import type { DiagramEdge, DiagramView } from "../shared/codebase-map.js";

const relations = {
  calls: "calls",
  "depends-on": "depends on",
  deploys: "deploys",
  reads: "reads",
  writes: "writes",
  "flows-to": "flows to",
};

export function edgeLabel(edge: DiagramEdge, phase: "before" | "after" | "map") {
  return phase === "before" && edge.beforeLabel ? edge.beforeLabel : (edge.label ?? relations[edge.kind]);
}

// Keep existing dependencies in the baseline until a new or changed step needs the new state.
export function actionPhase(action: DiagramEdge, current: "before" | "after") {
  if (action.change === "removed") return "before";
  return action.change === "unchanged" ? current : "after";
}

export function stepLabel(edge: DiagramEdge) {
  if (edge.change === "added") return "Added";
  if (edge.change === "removed") return "Removed";
  if (edge.change === "changed") return "Changed";
  return edge.kind === "depends-on" ? "Dependency" : "Step";
}

export function singleValueChange(diagram: DiagramView) {
  if (diagram.fileOverview || diagram.documented || diagram.branch) return undefined;
  const settings = diagram.nodes.filter((node) => node.values && node.values.before !== node.values.after);
  if (settings.length !== 1 || diagram.edges.some((edge) => edge.beforeLabel && edge.beforeLabel !== edge.label)) {
    return undefined;
  }
  const node = settings[0]!;
  return `${node.name} · ${node.values!.before} → ${node.values!.after}`;
}

export function diagramCaption(diagram: DiagramView, phase: "before" | "after", action?: DiagramEdge, compare = false) {
  if (action) {
    if (phase === "before" && action.change === "added") return "This step did not exist";
    if (phase === "after" && action.change === "removed") return "This step was removed";
    const label = edgeLabel(action, phase);
    if (diagram.documented || compare) return label;
    const source = diagram.nodes.find((node) => node.id === action.sourceId);
    const target = diagram.nodes.find((node) => node.id === action.targetId);
    if (!source || !target) return label;
    return action.label || (phase === "before" && action.beforeLabel)
      ? `${source.name} → ${target.name} · ${label}`
      : `${source.name} ${label} ${target.name}`;
  }
  if (diagram.documented || diagram.fileOverview) return undefined;

  // Values already appear inside the nodes. Use the closing frame to show the delta.
  const settings = diagram.nodes.filter((n) => n.values && n.values.before !== n.values.after);
  const changes = diagram.edges.filter((edge) => edge.beforeLabel && edge.beforeLabel !== edgeLabel(edge, "after"));
  const edge = changes[0];
  if (compare) return edge && edgeLabel(edge, phase);
  if (phase === "before") return edge?.beforeLabel;
  const setting = settings[0];
  if (settings.length + changes.length > 1) {
    return [
      settings.length && `${settings.length} ${settings.length === 1 ? "setting" : "settings"} changed`,
      changes.length && `${changes.length} ${changes.length === 1 ? "connection" : "connections"} changed`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (setting?.values) return `${setting.name} · ${setting.values.before} → ${setting.values.after}`;
  if (edge) return `${edge.beforeLabel} → ${edgeLabel(edge, "after")}`;
  return undefined;
}

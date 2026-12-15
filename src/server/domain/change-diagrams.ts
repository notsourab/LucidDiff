import {
  relationId, type CodebaseMap, type DiagramEdge, type DiagramNode, type DiagramSpec, type DiagramView,
  type MapChange, type MapComponent, type MapRelation, type RevisionDiagrams,
} from "../../shared/codebase-map.js";
import type { Block, BlockKind, Revision } from "../../shared/explanation.js";
import { applyMapChanges, type MapGraph } from "./codebase-map.js";
import { sameCodeReference } from "./explanation.js";

export interface DiagramCheck {
  views: RevisionDiagrams;
  problems: string[];
  changes: MapChange[];
  mapCommit: string | null;
}

type MapSnapshot = (commit?: string) => Promise<CodebaseMap | null>;

const MAX_ELEMENTS = 60;

// Standalone diagrams and older v1 diagrams both resolve evidence through Block claims.
function embeddedSlide(block: Block): DiagramView | string | undefined {
  if (!block.diagram || block.diagrams?.length) return;
  const { elements, relations, mode } = block.diagram;
  const items = [...elements, ...relations];
  if (mode && (!elements.length || elements.some((e) => e.componentId !== undefined) ||
      items.some((item) => !item.claimIds.length || !item.label.trim()))) {
    return "Standalone diagrams require labeled elements and cited claims for every element and relation.";
  }
  if (mode === "documented" && (!relations.length || items.some((item) => item.change !== "unchanged"))) {
    return "A documented workflow needs ordered steps without runtime changes.";
  }
  if (elements.length + relations.length > MAX_ELEMENTS) return "A diagram exceeds 60 elements.";
  const ids = new Set(elements.map((element) => element.id));
  if (ids.size !== elements.length || relations.some(({ source, target }) => !ids.has(source) || !ids.has(target))) {
    return "A diagram contains duplicate elements or a missing relation endpoint.";
  }
  const claims = new Map(block.claims.map((claim) => [claim.id, claim]));
  if (items.some(({ claimIds }) => claimIds.some((id) => !claims.has(id)))) {
    return "A diagram references a missing claim in its Block.";
  }
  const references = (claimIds: string[]) => [...new Map(claimIds.flatMap((id) => claims.get(id)?.references ?? [])
    .map((reference) => [JSON.stringify(reference), reference])).values()];
  return {
    kind: block.kind, question: block.question, levelId: null, levelName: block.title,
    ...(mode === "documented" && { documented: true }),
    nodes: elements.map(({ id, label, change, claimIds, values }) => ({
      ...(values && { values }),
      id, name: label, change, claimIds, references: references(claimIds), kind: block.kind, parentId: null,
    })),
    edges: relations.map(({ source, target, label, change, claimIds }, index) => ({
      id: JSON.stringify([source, target, index]), sourceId: source, targetId: target, label,
      change, claimIds, references: references(claimIds), kind: "depends-on",
    })),
  };
}

export async function checkDiagrams(revision: Revision, snapshot: MapSnapshot): Promise<DiagramCheck> {
  const result: DiagramCheck = { views: [], problems: [], changes: [], mapCommit: null };
  for (const [blockIndex, block] of revision.blocks.entries()) {
    const slide = embeddedSlide(block);
    if (typeof slide === "string") result.problems.push(slide);
    else if (slide) result.views.push({ blockIndex, slides: [slide] });
  }
  const specs = revision.blocks.flatMap((block) => block.diagrams ?? []);
  const legacyIds = revision.blocks.flatMap((block) => block.diagram?.elements.flatMap((element) => element.componentId ? [element.componentId] : []) ?? []);
  if (!specs.length && !legacyIds.length) return result;
  const commit = specs[0]?.mapCommit;
  const map = await snapshot(commit);
  if (!map) {
    result.problems.push("The Codebase map checkpoint for this Revision is unavailable.");
    return result;
  }
  if (legacyIds.some((id) => !map.components.some((component) => component.id === id))) {
    result.problems.push("A Diagram references a component absent from the Codebase map.");
  }
  if (!specs.length) return result;
  if (specs.some((spec) => spec.mapCommit !== map.commit)) {
    result.problems.push("A Revision must derive all diagrams from one Codebase map checkpoint.");
    return result;
  }
  result.mapCommit = map.commit;
  result.changes = uniqueChanges(specs);
  const after = applyMapChanges(map, result.changes);
  if ("problem" in after) {
    result.problems.push(after.problem);
    return result;
  }
  for (const [blockIndex, block] of revision.blocks.entries()) {
    const claims = new Set(block.claims.map(({ id }) => id));
    const slides = (block.diagrams ?? []).flatMap((spec) => {
      const slide = buildSlide(block.kind, spec, map, after.graph, after.touched);
      if (typeof slide === "string") {
        result.problems.push(slide);
        return [];
      }
      const elements = new Set([...slide.nodes, ...slide.edges].map(({ id }) => id));
      for (const [id, claimIds] of Object.entries(spec.claimIdsByElement)) {
        if (!elements.has(id) || claimIds.some((claimId) => !claims.has(claimId))) {
          result.problems.push("A diagram claim references an element or claim outside its slide and Block.");
          return [];
        }
      }
      if (spec.changes.some((change) => {
        const id = changeTarget(change);
        const shown = [...slide.nodes, ...slide.edges].find((item) => item.id === id);
        return shown && !shown.claimIds.length;
      })) {
        result.problems.push("Every change shown directly in a slide must cite a claim in its Block.");
        return [];
      }
      return [slide];
    });
    if (slides.length) {
      result.views.push({ blockIndex, slides });
      const problem = hierarchyProblem(block.diagrams ?? [], map, after.graph);
      if (problem) result.problems.push(problem);
    }
  }
  return result;
}

function uniqueChanges(specs: DiagramSpec[]): MapChange[] {
  return [...new Map(specs.flatMap(({ changes }) => changes).map((change) => [JSON.stringify(change), change])).values()];
}

function changeTarget(change: MapChange): string {
  switch (change.kind) {
    case "add-component": return change.component.id;
    case "update-component":
    case "remove-component": return change.componentId;
    case "add-relation":
    case "remove-relation": return relationId(change.relation);
  }
}

function hierarchyProblem(specs: DiagramSpec[], before: MapGraph, after: MapGraph): string | undefined {
  const parts = new Map([...before.components, ...after.components].map((component) => [component.id, component]));
  const changedIds = new Set(uniqueChanges(specs).flatMap((change) => {
    if (change.kind === "add-relation" || change.kind === "remove-relation") return [change.relation.sourceId, change.relation.targetId];
    return [changeTarget(change)];
  }));
  if (!changedIds.size) return;
  const services = new Set([...changedIds].map((id) => serviceOf(id, parts)));
  const levels = new Set(specs.map(({ levelId }) => levelId));
  for (const service of services) {
    if (!service) continue;
    const descendants = [...changedIds].filter((id) => id !== service && serviceOf(id, parts) === service);
    if (descendants.length && ![...levels].some((level) => level !== null && serviceOf(level, parts) === service)) {
      return "A diagram is missing the changed detail inside a service.";
    }
  }
  if (services.size > 1 && !levels.has(null)) return "A change spanning services requires a diagram at the app level.";
  if (services.size === 1 && levels.has(null) && ![...services].some((service) => service && changedIds.has(service))) {
    return "A change within one service must be drawn inside that service.";
  }
  return undefined;
}

function buildSlide(kind: BlockKind, spec: DiagramSpec, before: MapGraph, after: MapGraph, touched: Set<string>): DiagramView | string {
  const beforeParts = new Map(before.components.map((part) => [part.id, part]));
  const afterParts = new Map(after.components.map((part) => [part.id, part]));
  const parts = new Map([...beforeParts, ...afterParts]);
  const level = spec.levelId === null ? undefined : parts.get(spec.levelId);
  if (spec.levelId !== null && !level) return "A diagram references a missing level in the Codebase map.";
  const neighbours = adjacentServices(level, parts, [...before.relations, ...after.relations]);
  const visible = new Set(spec.componentIds);
  const nodes: DiagramNode[] = [];
  for (const id of visible) {
    const part = parts.get(id);
    if (!part) return `Diagram component ${id} is absent from the before and after map.`;
    if (part.parentId !== spec.levelId && !neighbours.has(id)) return `Diagram component ${id} is outside the diagram level.`;
    const oldPart = beforeParts.get(id);
    const newPart = afterParts.get(id);
    const changed = touched.has(id) || [...touched].some((changedId) => descendsFrom(changedId, id, parts));
    const update = spec.changes.find((change) => change.kind === "update-component" && change.componentId === id);
    nodes.push({
      ...(update?.kind === "update-component" && update.values ? { values: update.values } : {}),
      ...part,
      references: oldPart?.references ?? part.references,
      ...(oldPart && newPart && changed ? { afterReferences: newPart.references } : {}),
      change: !oldPart ? "added" : !newPart ? "removed" : changed ? "changed" : "unchanged",
      claimIds: spec.claimIdsByElement[id] ?? [],
    });
  }

  const beforeEdges = visibleRelations(before.relations, visible, parts);
  const afterEdges = visibleRelations(after.relations, visible, parts);
  const edges: DiagramEdge[] = [...new Map([...beforeEdges, ...afterEdges])].map(([id, edge]) => {
    const before = beforeEdges.get(id);
    const after = afterEdges.get(id);
    const changed = before && after && (
      before.label !== after.label || before.references.length !== after.references.length
      || before.references.some((reference, index) => {
        const successor = after.references[index];
        return !successor || !sameCodeReference(reference, successor);
      })
    );
    return {
      ...edge, id, references: before?.references ?? edge.references,
      change: !before ? "added" : !after ? "removed" : changed ? "changed" : "unchanged",
      claimIds: spec.claimIdsByElement[id] ?? [],
      ...(changed ? { afterReferences: after.references } : {}),
      ...(before && after && before.label !== after.label ? { beforeLabel: before.label ?? before.kind.replace(/-/g, " ") } : {}),
    };
  });
  if (nodes.length + edges.length > MAX_ELEMENTS) return "A diagram exceeds 60 elements. Focus it on a smaller neighbourhood.";
  if (!nodes.some(({ change }) => change !== "unchanged") && !edges.some(({ change }) => change !== "unchanged")) {
    return "A changed-neighbourhood diagram must show at least one change.";
  }
  const { actionOrder, branch, sequence, transitions } = spec;
  const active = new Map(nodes.filter(node => node.change !== "removed").map(node => [node.id, node]));
  for (const step of sequence ?? []) {
    if (!active.has(step.from) || !active.has(step.to) ||
        ![step.from, step.to].some(id => active.get(id)?.claimIds.includes(step.claimId))) {
      return "Each message must cite a participant claim and use visible after-state components.";
    }
  }
  for (const step of transitions ?? []) {
    if (!active.get(step.componentId)?.claimIds.includes(step.claimId)) {
      return "Each transition must cite a claim on its visible after-state component.";
    }
  }
  if (branch) {
    const steps = [branch.decision, ...branch.paths.flatMap((path) => path.steps)];
    if (branch.join) steps.push(branch.join);
    if (steps.some((id) => !active.has(id))) return "A branch references a component outside the after-state.";
    const evidence = spec.claimIdsByElement[branch.decision];
    if (branch.paths.some((path) => !Array.isArray(evidence) || !evidence.includes(path.claimId))) {
      return "Each path must cite a claim attached to the decision component.";
    }
  }
  if (actionOrder !== undefined) {
    if (new Set(actionOrder).size !== actionOrder.length) return "A diagram action order repeats a relation.";
    const visibleIds = new Set(edges.map(({ id }) => id));
    if (actionOrder.some((id) => !visibleIds.has(id))) {
      return "A diagram action order references a relation outside its slide.";
    }
  }
  return {
    kind, levelId: spec.levelId, levelName: level?.name ?? "Services", question: spec.question, nodes, edges,
    ...(branch && { branch }),
    ...(sequence && { sequence }),
    ...(transitions && { transitions }),
    ...(actionOrder !== undefined ? { actionOrder } : {}),
  };
}

function visibleRelations(relations: MapRelation[], visible: Set<string>, parts: Map<string, MapComponent>): Map<string, MapRelation> {
  const edges = new Map<string, MapRelation>();
  for (const relation of relations) {
    const sourceId = nearestVisibleAncestor(relation.sourceId, visible, parts);
    const targetId = nearestVisibleAncestor(relation.targetId, visible, parts);
    if (!sourceId || !targetId || sourceId === targetId) continue;
    const projected = { ...relation, sourceId, targetId };
    const id = relationId(projected);
    const prior = edges.get(id);
    if (!prior || (sourceId === relation.sourceId && targetId === relation.targetId)) edges.set(id, projected);
  }
  return edges;
}

function adjacentServices(level: MapComponent | undefined, parts: Map<string, MapComponent>, relations: MapRelation[]): Set<string> {
  const neighbours = new Set<string>();
  if (!level) return neighbours;
  const service = serviceOf(level.id, parts);
  for (const { sourceId, targetId } of relations) {
    const source = serviceOf(sourceId, parts);
    const target = serviceOf(targetId, parts);
    if (source === target) continue;
    if (source === service && target) neighbours.add(target);
    if (target === service && source) neighbours.add(source);
  }
  return neighbours;
}

function nearestVisibleAncestor(id: string, visible: Set<string>, parts: Map<string, MapComponent>): string | undefined {
  let component = parts.get(id);
  while (component) {
    if (visible.has(component.id)) return component.id;
    component = component.parentId === null ? undefined : parts.get(component.parentId);
  }
  return undefined;
}

function descendsFrom(id: string, ancestor: string, parts: Map<string, MapComponent>): boolean {
  let component = parts.get(id);
  while (component && component.parentId !== null) {
    if (component.parentId === ancestor) return true;
    component = parts.get(component.parentId);
  }
  return false;
}

function serviceOf(id: string, parts: Map<string, MapComponent>): string | undefined {
  let component = parts.get(id);
  while (component?.parentId) component = parts.get(component.parentId);
  return component?.id;
}

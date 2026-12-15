import { relationId, type CodebaseMap, type ExecutionBranch, type MessageStep, type StateTransition, type MapChange, type MapComponent, type MapRelation } from "../../shared/codebase-map.js";
import { parseCodeReference } from "./explanation.js";

export interface MapGraph {
  components: MapComponent[];
  relations: MapRelation[];
}

const COMPONENT_KINDS = new Set(["application-code", "infrastructure", "data-flow"]);
const RELATION_KINDS = new Set(["calls", "depends-on", "deploys", "reads", "writes", "flows-to"]);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;

function webUrl(value: unknown): value is string {
  if (!isText(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function references(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const parsed = value.map(parseCodeReference);
  return parsed.every((reference) => reference !== undefined) ? parsed : undefined;
}

function decodeComponent(value: unknown): MapComponent | undefined {
  const component = record(value);
  if (!component || !onlyKeys(component, ["id", "name", "kind", "parentId", "openWikiUrl", "references"])) return undefined;
  const { id, name, kind, parentId, openWikiUrl } = component;
  const sources = references(component.references);
  if (!isText(id) || id.length > 500 || !isText(name) || !sources || !isText(kind) || !COMPONENT_KINDS.has(kind)) return undefined;
  if (parentId !== null && !isText(parentId)) return undefined;
  if (openWikiUrl !== undefined && !webUrl(openWikiUrl)) return undefined;
  if (!sources.some(({ file }) => id.startsWith(`${file}#`) && id.length > file.length + 1)) return undefined;
  return { id, name, kind: kind as MapComponent["kind"], parentId, references: sources, ...(openWikiUrl && { openWikiUrl }) };
}

function decodeRelationKey(value: unknown): Pick<MapRelation, "sourceId" | "targetId" | "kind"> | undefined {
  const relation = record(value);
  if (!relation) return undefined;
  const { sourceId, targetId, kind } = relation;
  if (!isText(sourceId) || !isText(targetId) || sourceId === targetId || !isText(kind) || !RELATION_KINDS.has(kind)) return undefined;
  return { sourceId, targetId, kind: kind as MapRelation["kind"] };
}

function decodeRelation(value: unknown): MapRelation | undefined {
  const relation = record(value);
  const key = decodeRelationKey(value);
  if (!relation || !key || !onlyKeys(relation, ["sourceId", "targetId", "kind", "label", "references"])) return undefined;
  const sources = references(relation.references);
  if (!sources || (relation.label !== undefined && !isText(relation.label))) return undefined;
  return { ...key, references: sources, ...(relation.label && { label: relation.label }) };
}

export function parseMapGraph(value: unknown): MapGraph | undefined {
  const graph = record(value);
  if (!graph || !Array.isArray(graph.components) || !Array.isArray(graph.relations)) return undefined;
  const components = graph.components.map(decodeComponent);
  const relations = graph.relations.map(decodeRelation);
  return components.every((c) => c !== undefined) && relations.every((r) => r !== undefined)
    ? { components, relations }
    : undefined;
}

/** A valid graph is a rooted hierarchy. Relations and parents must resolve in that graph. */
export function graphProblem({ components, relations }: MapGraph): string | undefined {
  const byId = new Map(components.map((component) => [component.id, component]));
  if (components.length !== byId.size) return "The map contains duplicate component IDs.";
  for (const component of components) {
    const visited = new Set([component.id]);
    let parentId = component.parentId;
    while (parentId !== null) {
      const parent = byId.get(parentId);
      if (!parent) return `The parent of ${component.name} is missing.`;
      if (visited.has(parentId)) return `The parent hierarchy of ${component.name} contains a cycle.`;
      visited.add(parentId);
      parentId = parent.parentId;
    }
  }
  if (new Set(relations.map(relationId)).size !== relations.length) return "The map contains duplicate relations.";
  for (const relation of relations) {
    if (!byId.has(relation.sourceId) || !byId.has(relation.targetId)) return "A relation references a missing component.";
  }
  return undefined;
}

export function parseMapChange(value: unknown): MapChange | undefined {
  const change = record(value);
  if (!change) return undefined;
  switch (change.kind) {
    case "add-component": {
      const component = decodeComponent(change.component);
      return component && onlyKeys(change, ["kind", "component"]) ? { kind: "add-component", component } : undefined;
    }
    case "update-component": {
      const source = references(change.references);
      const { componentId, openWikiUrl } = change;
      let values;
      if (change.values !== undefined) {
        const pair = record(change.values);
        if (!pair || !onlyKeys(pair, ["before", "after"]) || !isText(pair.before) || !isText(pair.after)
          || pair.before.length > 22 || pair.after.length > 22) return undefined;
        values = { before: pair.before, after: pair.after };
      }
      if (!onlyKeys(change, ["kind", "componentId", "references", "openWikiUrl", "values"])
        || !isText(componentId) || !source || (openWikiUrl !== undefined && !webUrl(openWikiUrl))) return undefined;
      return { kind: "update-component", componentId, references: source, ...(values && { values }), ...(openWikiUrl && { openWikiUrl }) };
    }
    case "remove-component":
      return isText(change.componentId) && onlyKeys(change, ["kind", "componentId"]) ? { kind: "remove-component", componentId: change.componentId } : undefined;
    case "add-relation": {
      const relation = decodeRelation(change.relation);
      return relation && onlyKeys(change, ["kind", "relation"]) ? { kind: "add-relation", relation } : undefined;
    }
    case "remove-relation": {
      const relation = decodeRelationKey(change.relation);
      return relation && onlyKeys(change, ["kind", "relation"])
        && onlyKeys(record(change.relation)!, ["sourceId", "targetId", "kind"]) ? { kind: "remove-relation", relation } : undefined;
    }
  }
}

export type AppliedMapChanges = { graph: MapGraph; touched: Set<string> } | { problem: string };

/** Applies a checked patch to its before-state. This operation does not build another map. */
export function applyMapChanges(map: MapGraph, changes: MapChange[]): AppliedMapChanges {
  const components = new Map(map.components.map((component) => [component.id, component]));
  const relations = new Map(map.relations.map((relation) => [relationId(relation), relation]));
  const touched = new Set<string>();
  const removed = new Set<string>();

  for (const change of changes) {
    switch (change.kind) {
      case "add-component":
        if (components.has(change.component.id)) return { problem: `Component ${change.component.id} already exists.` };
        components.set(change.component.id, change.component);
        touched.add(change.component.id);
        break;
      case "update-component": {
        const original = components.get(change.componentId);
        if (!original) return { problem: `Component ${change.componentId} does not exist in the map.` };
        components.set(change.componentId, { ...original, references: change.references, ...(change.openWikiUrl && { openWikiUrl: change.openWikiUrl }) });
        touched.add(change.componentId);
        break;
      }
      case "remove-component":
        if (!components.delete(change.componentId)) return { problem: `Component ${change.componentId} does not exist in the map.` };
        removed.add(change.componentId);
        touched.add(change.componentId);
        break;
      case "add-relation": {
        const id = relationId(change.relation);
        if (relations.has(id)) return { problem: "A relation being added already exists in the map." };
        relations.set(id, change.relation);
        touched.add(change.relation.sourceId).add(change.relation.targetId);
        break;
      }
      case "remove-relation":
        if (!relations.delete(relationId(change.relation))) return { problem: "A relation being removed does not exist in the map." };
        touched.add(change.relation.sourceId).add(change.relation.targetId);
        break;
    }
  }
  for (const [id, relation] of relations) {
    if (removed.has(relation.sourceId) || removed.has(relation.targetId)) {
      relations.delete(id);
      touched.add(relation.sourceId).add(relation.targetId);
    }
  }
  const graph = { components: [...components.values()], relations: [...relations.values()] };
  const problem = graphProblem(graph);
  return problem ? { problem } : { graph, touched };
}

export function stableMapGraph(next: MapGraph, previous: CodebaseMap | null): MapGraph {
  const known = new Map(previous?.components.map((part) => [part.id, part.name]));
  return {
    components: next.components.map((component) => ({ ...component, name: known.get(component.id) ?? component.name }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    relations: [...next.relations].sort((a, b) => relationId(a).localeCompare(relationId(b))),
  };
}

function isExecutionBranch(value: unknown): value is ExecutionBranch {
  const branch = record(value);
  if (!branch || !onlyKeys(branch, ["decision", "paths", "join"]) || !isText(branch.decision)) return false;
  const { paths, join } = branch;
  if (join !== undefined && !isText(join)) return false;
  if (!Array.isArray(paths) || paths.length !== 2) return false;
  const labels = new Set<string>();
  const seen = new Set([branch.decision]);
  if (isText(join)) seen.add(join);
  if (join === branch.decision) return false;
  for (const item of paths) {
    const path = record(item);
    if (!path || !onlyKeys(path, ["label", "steps", "claimId", "stop"])) return false;
    const { label, steps, claimId, stop } = path;
    if (!isText(label) || label.length > 48 || !isText(claimId) || !Array.isArray(steps)) return false;
    if (join === undefined ? !isText(stop) || stop.length > 100 : stop !== undefined) return false;
    labels.add(label.trim().toLowerCase());
    for (const id of steps) {
      if (!isText(id) || seen.has(id)) return false;
      seen.add(id);
    }
  }
  return labels.size === 2;
}

function validSteps(value: unknown, states: true): value is StateTransition[];
function validSteps(value: unknown, states: false): value is MessageStep[];
function validSteps(value: unknown, states: boolean) {
  const keys = ["from", "to", "label", "claimId"];
  if (states) keys.push("componentId");
  return Array.isArray(value) && value.length >= (states ? 1 : 2) && value.length <= 60 &&
    value.every((item) => {
      const step = record(item);
      return step && onlyKeys(step, keys) && keys.every((key) => isText(step[key]));
    });
}

export function parseDiagramSpec(value: unknown): import("../../shared/codebase-map.js").DiagramSpec | undefined {
  const input = record(value);
  if (!input || !onlyKeys(input, ["mapCommit", "levelId", "question", "componentIds", "changes", "claimIdsByElement", "actionOrder", "branch", "sequence", "transitions"])) return undefined;
  const { mapCommit, levelId, question, componentIds, changes, claimIdsByElement, actionOrder, branch } = input;
  if (branch !== undefined && !isExecutionBranch(branch)) return undefined;
  if (input.sequence !== undefined && !validSteps(input.sequence, false)) return undefined;
  if (input.transitions !== undefined && !validSteps(input.transitions, true)) return undefined;
  const claims = record(claimIdsByElement);
  if (typeof mapCommit !== "string" || !/^[a-f\d]{40}$/.test(mapCommit) || (levelId !== null && !isText(levelId))
    || !isText(question) || !Array.isArray(componentIds) || !componentIds.every(isText) || !componentIds.length
    || !Array.isArray(changes) || !claims
    || (actionOrder !== undefined && (!Array.isArray(actionOrder) || !actionOrder.every(isText)))) return undefined;
  const parsed = changes.map(parseMapChange);
  if (!parsed.every((change) => change !== undefined) || new Set(componentIds).size !== componentIds.length) return undefined;
  const associations: [string, string[]][] = [];
  for (const [element, ids] of Object.entries(claims)) {
    if (!Array.isArray(ids) || !ids.every(isText)) return undefined;
    associations.push([element, ids]);
  }
  return {
    mapCommit, levelId, question, componentIds, changes: parsed, claimIdsByElement: Object.fromEntries(associations),
    ...(branch && { branch }),
    ...(input.sequence && { sequence: input.sequence }),
    ...(input.transitions && { transitions: input.transitions }),
    ...(actionOrder !== undefined ? { actionOrder } : {}),
  };
}

function onlyKeys(object: Record<string, unknown>, fields: string[]) {
  return Object.keys(object).every((key) => fields.includes(key));
}

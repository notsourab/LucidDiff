import type { CodeReference } from "./explanation.js";

export type ComponentKind = "application-code" | "infrastructure" | "data-flow";
export type RelationKind = "calls" | "depends-on" | "deploys" | "reads" | "writes" | "flows-to";

export interface MapComponent {
  /** A repository-relative file path followed by # and the stable, qualified name in that file. */
  id: string;
  name: string;
  kind: ComponentKind;
  /** null denotes the application. Everything else belongs to exactly one component. */
  parentId: string | null;
  references: CodeReference[];
  openWikiUrl?: string;
}

export interface MapRelation {
  sourceId: string;
  targetId: string;
  kind: RelationKind;
  references: CodeReference[];
  label?: string;
}

export interface MapMerge {
  number: number;
  title: string;
  url: string;
  headSha: string;
  commit: string;
  mergedAt: string;
}

export interface CodebaseMap {
  repository: string;
  baseBranch: string;
  commit: string;
  components: MapComponent[];
  relations: MapRelation[];
  recentChanges: Record<string, MapMerge[]>;
}

export interface CodebaseMapResponse {
  repository: string;
  baseBranch: string;
  headCommit: string;
  mergesBehind: number;
  map: CodebaseMap | null;
}

interface ValueChange { before: string; after: string }

export type MapChange =
  | { kind: "add-component"; component: MapComponent }
  | { kind: "update-component"; componentId: string; references: CodeReference[]; openWikiUrl?: string; values?: ValueChange }
  | { kind: "remove-component"; componentId: string }
  | { kind: "add-relation"; relation: MapRelation }
  | { kind: "remove-relation"; relation: Pick<MapRelation, "sourceId" | "targetId" | "kind"> };

export interface MessageStep {
  from: string;
  to: string;
  label: string;
  claimId: string;
}

export interface StateTransition extends MessageStep {
  componentId: string;
}

/** A cited decision in the proposed code. Steps refer to visible components in execution order. */
export interface ExecutionBranch {
  decision: string;
  paths: [ExecutionPath, ExecutionPath];
  /** Shared continuation when both paths rejoin instead of returning. */
  join?: string;
}

export interface ExecutionPath {
  label: string;
  steps: string[];
  claimId: string;
  stop?: string;
}

export interface DiagramSpec {
  mapCommit: string;
  /** null draws services. Any other level draws that component's direct children and neighbouring services. */
  levelId: string | null;
  question: string;
  componentIds: string[];
  changes: MapChange[];
  /** Maps component IDs or relation IDs to supporting claims in this Block. */
  claimIdsByElement: Record<string, string[]>;
  /** Relations in action order, using their IDs as drawn on this slide. */
  actionOrder?: string[];
  branch?: ExecutionBranch;
  sequence?: MessageStep[];
  transitions?: StateTransition[];
}

export type ChangeMark = "added" | "removed" | "changed" | "unchanged";

export interface DiagramNode extends MapComponent {
  change: ChangeMark;
  claimIds: string[];
  values?: ValueChange;
  previousPath?: string;
  fileStats?: { additions: number; deletions: number };
  afterReferences?: CodeReference[];
}

export interface DiagramEdge extends MapRelation {
  id: string;
  change: ChangeMark;
  claimIds: string[];
  afterReferences?: CodeReference[];
  beforeLabel?: string;
}

export interface DiagramView {
  fileOverview?: boolean;
  documented?: boolean;
  kind: ComponentKind;
  levelId: string | null;
  levelName: string;
  question: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  actionOrder?: string[];
  branch?: ExecutionBranch;
  sequence?: MessageStep[];
  transitions?: StateTransition[];
}

export const relationId = ({ sourceId, targetId, kind }: Pick<MapRelation, "sourceId" | "targetId" | "kind">) =>
  JSON.stringify([sourceId, targetId, kind]);

export type RevisionDiagrams = Array<{ blockIndex: number; slides: DiagramView[] }>;

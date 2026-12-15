import type { DiagramSpec, DiagramView, RevisionDiagrams } from "./codebase-map.js";

export interface CodeReference {
  file: string;
  commit: string;
  /** One-based inclusive line range. */
  startLine: number;
  endLine: number;
}

export interface Claim {
  id: string;
  text: string;
  references: CodeReference[];
}

export interface Risk extends Claim {
  severity: "high" | "medium" | "low";
  challenged: boolean;
  reviewLimit?: string;
}

export type BlockKind = "application-code" | "infrastructure" | "data-flow";

export type ChangeMark = "added" | "removed" | "changed" | "unchanged";

export interface DiagramElement {
  id: string;
  label: string;
  change: ChangeMark;
  claimIds: string[];
  componentId?: string;
  values?: { before: string; after: string };
}

export interface DiagramRelation {
  source: string;
  target: string;
  label: string;
  change: ChangeMark;
  claimIds: string[];
}

export interface Diagram {
  mode?: "documented" | "change";
  elements: DiagramElement[];
  relations: DiagramRelation[];
}

export interface Block {
  kind: BlockKind;
  title: string;
  claims: Claim[];
  question: string;
  diagram?: Diagram;
  diagrams?: DiagramSpec[];
  terraformPlan?: { status: "attached"; url: string } | { status: "not-attached" };
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  /** Zero-based index into options. */
  answer: number;
  explanation: Claim;
}

export type IssueSnapshot =
  | { source: "issue"; title: string; body: string; url: string }
  | { source: "pr-description"; title: string; body: string };

export interface Revision {
  number: number;
  commit: string;
  builder: { agent: string; model: string };
  issue: IssueSnapshot;
  asked: string;
  mixedPurpose?: boolean;
  delivered: Claim[];
  outOfScope: Claim[];
  uncertainty: Claim[];
  risks: Risk[];
  blocks: Block[];
  diagramOmission?: string;
  unappliedSuggestions: { count: number; links: string[] };
  quiz: QuizQuestion[];
}

export interface ExplanationFile {
  schemaVersion: 1;
  repository: string;
  pullRequest: number;
  revisions: Revision[];
}

export interface Coverage {
  coveredFiles: string[];
  changedFiles: string[];
  ratio: number;
}

export interface ClaimCheck {
  id: string;
  passed: boolean;
  reasons: string[];
}

export interface RevisionCheck {
  passed: boolean;
  claims: ClaimCheck[];
  coverage: Coverage;
  problems: string[];
  diagrams?: RevisionDiagrams;
  fileOverview?: DiagramView[];
}

import type {
  Block, Claim, CodeReference, Diagram, DiagramElement, DiagramRelation, ExplanationFile,
  IssueSnapshot, QuizQuestion, Revision, Risk,
} from "../../shared/explanation.js";
import { parseDiagramSpec } from "./codebase-map.js";
import { isRepositoryId } from "./watched-repo.js";

/** Whether a PR's latest commit has a Revision that passed its Check. */
export type ExplanationStatus =
  | { state: "not-yet-explained"; revision?: number; commit?: string; newerCommits?: true }
  | { state: "explained"; revision: number; commit: string; newerCommits: false };

export const NOT_YET_EXPLAINED: ExplanationStatus = { state: "not-yet-explained" };

type JsonObject = Record<string, unknown>;
type Guard<T> = (value: unknown) => value is T;

function object(value: unknown, fields: string[]): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every((key) => fields.includes(key));
}

function list<T>(value: unknown, guard: Guard<T>): value is T[] {
  return Array.isArray(value) && value.every(guard);
}

function text(value: unknown): value is string {
  return typeof value === "string";
}

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function positiveInteger(value: unknown): value is number {
  return nonnegativeInteger(value) && value > 0;
}

export function isCommit(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
}

function httpsLink(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isCodeReference(value: unknown): value is CodeReference {
  return object(value, ["file", "commit", "startLine", "endLine"])
    && typeof value.file === "string" && !value.file.includes("\0")
    && value.file.split("/").every((part) => part && part !== "." && part !== "..")
    && isCommit(value.commit) && positiveInteger(value.startLine) && positiveInteger(value.endLine)
    && value.endLine >= value.startLine;
}

export function sameCodeReference(first: CodeReference, second: CodeReference): boolean {
  return first.file === second.file && first.commit === second.commit
    && first.startLine === second.startLine && first.endLine === second.endLine;
}

export function parseCodeReference(value: unknown): CodeReference | undefined {
  return isCodeReference(value) ? value : undefined;
}

function claimFields(value: JsonObject): boolean {
  return typeof value.id === "string" && value.id.length > 0 && text(value.text)
    && list(value.references, isCodeReference);
}

function isClaim(value: unknown): value is Claim {
  return object(value, ["id", "text", "references"]) && claimFields(value);
}

function isRisk(value: unknown): value is Risk {
  return object(value, ["id", "text", "references", "severity", "challenged", "reviewLimit"]) && claimFields(value)
    && (value.severity === "high" || value.severity === "medium" || value.severity === "low")
    && typeof value.challenged === "boolean"
    && (value.reviewLimit === undefined || (typeof value.reviewLimit === "string" && value.reviewLimit.trim() !== ""));
}

function diagramFields(value: JsonObject): boolean {
  return text(value.label) && list(value.claimIds, text)
    && (value.change === "added" || value.change === "removed" || value.change === "changed" || value.change === "unchanged");
}

function isDiagramElement(value: unknown): value is DiagramElement {
  return object(value, ["id", "label", "change", "claimIds", "componentId", "values"]) && text(value.id)
    && (value.values === undefined || (value.change === "changed" && object(value.values, ["before", "after"])
      && text(value.values.before) && text(value.values.after) && value.values.before.trim() !== value.values.after.trim()
      && [value.values.before, value.values.after].every(v => v.trim().length > 0 && v.length <= 22)))
    && (value.componentId === undefined || text(value.componentId)) && diagramFields(value);
}

function isDiagramRelation(value: unknown): value is DiagramRelation {
  return object(value, ["source", "target", "label", "change", "claimIds"]) && text(value.source)
    && text(value.target) && diagramFields(value);
}

function isDiagram(value: unknown): value is Diagram {
  return object(value, ["elements", "relations", "mode"])
    && (value.mode === undefined || value.mode === "change" || value.mode === "documented") && list(value.elements, isDiagramElement)
    && list(value.relations, isDiagramRelation);
}

function isBlock(value: unknown): value is Block {
  return object(value, ["kind", "title", "claims", "question", "diagram", "diagrams", "terraformPlan"])
    && (value.kind === "application-code" || value.kind === "infrastructure" || value.kind === "data-flow")
    && text(value.title) && list(value.claims, isClaim) && text(value.question)
    && (value.diagram === undefined || isDiagram(value.diagram))
    && (value.diagrams === undefined || (Array.isArray(value.diagrams) && value.diagrams.every(parseDiagramSpec)))
    && (value.terraformPlan === undefined || (value.kind === "infrastructure" && isTerraformPlan(value.terraformPlan)));
}

function isTerraformPlan(value: unknown): value is NonNullable<Block["terraformPlan"]> {
  return object(value, ["status", "url"])
    && (value.status === "attached" ? httpsLink(value.url) : value.status === "not-attached" && value.url === undefined);
}

function isQuizQuestion(value: unknown): value is QuizQuestion {
  return object(value, ["id", "question", "options", "answer", "explanation"])
    && text(value.id) && text(value.question) && list(value.options, text) && value.options.length >= 2
    && nonnegativeInteger(value.answer) && value.answer < value.options.length && isClaim(value.explanation);
}

function isIssueSnapshot(value: unknown): value is IssueSnapshot {
  return object(value, ["source", "title", "body", "url"]) && text(value.title) && text(value.body)
    && (value.source === "issue" ? httpsLink(value.url) : value.source === "pr-description" && value.url === undefined);
}

function isRevision(value: unknown): value is Revision {
  return object(value, [
    "number", "commit", "builder", "issue", "asked", "mixedPurpose", "delivered", "outOfScope", "uncertainty",
    "risks", "blocks", "diagramOmission", "unappliedSuggestions", "quiz",
  ]) && positiveInteger(value.number) && isCommit(value.commit)
    && object(value.builder, ["agent", "model"]) && text(value.builder.agent) && text(value.builder.model)
    && isIssueSnapshot(value.issue) && text(value.asked) && list(value.delivered, isClaim)
    && (value.mixedPurpose === undefined || typeof value.mixedPurpose === "boolean")
    && list(value.outOfScope, isClaim) && list(value.uncertainty, isClaim) && list(value.risks, isRisk)
    && (value.diagramOmission === undefined || text(value.diagramOmission))
    && list(value.blocks, isBlock) && object(value.unappliedSuggestions, ["count", "links"])
    && nonnegativeInteger(value.unappliedSuggestions.count) && list(value.unappliedSuggestions.links, httpsLink)
    && list(value.quiz, isQuizQuestion);
}

export function parseRevision(value: unknown): Revision | undefined {
  return isRevision(value) ? value : undefined;
}

export function parseExplanation(value: unknown): ExplanationFile | undefined {
  if (!object(value, ["schemaVersion", "repository", "pullRequest", "revisions"])
    || (value.schemaVersion !== 1 && value.schemaVersion !== 0) || !isRepositoryId(value.repository)
    || !positiveInteger(value.pullRequest) || !Array.isArray(value.revisions)) return undefined;
  const revisions: unknown = value.schemaVersion === 0 ? value.revisions.map(upgradeRevision) : value.revisions;
  if (!list(revisions, isRevision) || revisions.length === 0
    || !revisions.every((revision, index) => revision.number === index + 1)) return undefined;
  return { schemaVersion: 1, repository: value.repository, pullRequest: value.pullRequest, revisions };
}

/** The draft v0 shape predates the Quiz and Challenge fields. */
function upgradeRevision(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  return {
    quiz: [],
    ...value,
    ...("risks" in value && Array.isArray(value.risks) ? {
      risks: value.risks.map((risk: unknown) => {
        if (risk === null || typeof risk !== "object" || Array.isArray(risk)) return risk;
        return { challenged: false, ...risk };
      }),
    } : {}),
  };
}

export function revisionClaims(revision: Revision): Claim[] {
  return [
    ...revision.delivered, ...revision.outOfScope, ...revision.uncertainty, ...revision.risks,
    ...revision.blocks.flatMap((block) => block.claims), ...revision.quiz.map((question) => question.explanation),
  ];
}

export function codeLines(text: string): string[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

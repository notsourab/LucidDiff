import { CheckCache, fingerprint } from "../repositories/check-cache.js";
import type { Claim, ClaimCheck, CodeReference, Coverage, Revision, RevisionCheck } from "../../shared/explanation.js";
import type { DiagramCheck } from "../domain/change-diagrams.js";
import { codeLines, revisionClaims } from "../domain/explanation.js";
import { changedFileSlides } from "../domain/changed-file-slides.js";
import type { GitHubError, PullRequestDetail, PullRequestFile } from "../domain/github.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";

/** Checks the existence of code citations. The GitHub snapshot cannot establish the truth of the prose. */
export class CheckService {
  constructor(
    private readonly github: GitHubGateway,
    private readonly architecture?: (repository: string, pullRequest: PullRequestDetail, revision: Revision) => Promise<DiagramCheck>,
    private readonly cache?: CheckCache,
  ) {}

  async check(
    repository: string, pullRequest: PullRequestDetail, revision: Revision,
    loadCommits?: () => ReturnType<GitHubGateway["getPullRequestCommits"]>,
  ): Promise<Result<RevisionCheck, GitHubError>> {
    const architecture = await this.architecture?.(repository, pullRequest, revision);
    // Only reader requests opt in. Builds and explicit verification always run fresh.
    const cache = loadCommits ? this.cache : undefined;
    const key = fingerprint([repository, pullRequest.number, revision.number]);
    const inputs = fingerprint([pullRequest.baseBranch, pullRequest.baseSha, revision, architecture]);
    const cached = await cache?.read(key, inputs);
    const head = pullRequest.headSha;
    if (cached?.head === head) return ok(cached.check);

    const listed = await (loadCommits?.() ?? this.github.getPullRequestCommits(repository, pullRequest.number));
    if (!listed.ok) return listed;
    const position = listed.value.indexOf(revision.commit);
    const prefix = listed.value.slice(0, position + 1);
    const history = fingerprint(prefix);
    // An append preserves earlier checks. A force push can invalidate their citations.
    const result = cached && position >= 0 && cached.history === history
      ? ok(cached.check)
      : await this.verify(repository, pullRequest, revision, new Set(prefix), architecture);
    if (result.ok && result.value.passed) {
      await cache?.write(key, { inputs, head, history, check: result.value });
    }
    return result;
  }

  private async verify(
    repository: string, pullRequest: PullRequestDetail, revision: Revision,
    commits: Set<string>, architecture: DiagramCheck | undefined,
  ): Promise<Result<RevisionCheck, GitHubError>> {
    const problems = architecture?.problems ?? [];
    let files: PullRequestFile[] = [];

    if (!commits.has(revision.commit)) {
      problems.push(`Revision commit ${revision.commit} is not part of this PR`);
    } else {
      const changed = await this.github.getChangedFiles(repository, pullRequest, revision.commit);
      if (!changed.ok) {
        if (changed.error.kind === "unavailable") return changed;
        problems.push(`GitHub could not find the changed files for ${revision.commit}`);
      } else {
        files = changed.value;
      }
    }

    const changedPaths = new Set(files.flatMap((file) => file.previousPath ? [file.path, file.previousPath] : [file.path]));
    const lineCounts = new Map<string, number | null>();
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    const claims = revisionClaims(revision);
    for (const { id } of claims) {
      if (seen.has(id)) duplicates.add(id);
      seen.add(id);
    }

    const verdicts: ClaimCheck[] = [];
    const passing: Claim[] = [];
    for (const claim of claims) {
      const reasons: string[] = [];
      if (duplicates.has(claim.id)) reasons.push("Claim ID is used more than once");
      if (claim.references.length === 0) reasons.push("Claim has no code references");
      for (const reference of claim.references) {
        if (!commits.has(reference.commit)
          && (reference.commit !== pullRequest.baseSha || !changedPaths.has(reference.file))) {
          reasons.push(`Commit ${reference.commit} is not part of this PR at the Revision commit`);
          continue;
        }
        const lines = await this.lineCount(repository, reference, lineCounts);
        if (!lines.ok) return lines;
        if (lines.value === null) {
          reasons.push(`File ${reference.file} does not exist at ${reference.commit}`);
        } else if (reference.endLine > lines.value) {
          reasons.push(`Line range ${reference.startLine}–${reference.endLine} exceeds ${reference.file} at ${reference.commit} (${lines.value} lines)`);
        }
      }
      const passed = reasons.length === 0;
      if (passed) passing.push(claim);
      verdicts.push({ id: claim.id, passed, reasons });
    }

    for (const change of architecture?.changes ?? []) {
      const references = change.kind === "add-component" ? change.component.references
        : change.kind === "update-component" ? change.references
          : change.kind === "add-relation" ? change.relation.references : [];
      for (const reference of references) {
        if (!commits.has(reference.commit) || !changedPaths.has(reference.file)) {
          problems.push(`Diagram evidence ${reference.file} at ${reference.commit} is outside this PR's change.`);
          continue;
        }
        const lines = await this.lineCount(repository, reference, lineCounts);
        if (!lines.ok) return lines;
        if (lines.value === null || reference.endLine > lines.value) problems.push(`Invalid diagram evidence in ${reference.file}.`);
      }
    }

    const passed = problems.length === 0 && verdicts.every((verdict) => verdict.passed);
    const hasDiagram = architecture?.views.some(({ slides }) => slides.some(({ nodes }) => nodes.length > 0));
    return ok({
      passed,
      claims: verdicts,
      coverage: computeCoverage(passing, files),
      problems,
      ...(architecture?.views.length ? { diagrams: architecture.views } : {}),
      ...(passed && !hasDiagram && files.length
        ? { fileOverview: changedFileSlides(files, passing, pullRequest.baseSha) }
        : {}),
    });
  }

  private async lineCount(
    repository: string, reference: CodeReference, lineCounts: Map<string, number | null>,
  ): Promise<Result<number | null, GitHubError>> {
    const key = `${reference.commit}:${reference.file}`;
    const cached = lineCounts.get(key);
    if (cached !== undefined) return ok(cached);
    const result = await this.github.getFileAtCommit(repository, reference.file, reference.commit);
    if (!result.ok && result.error.kind === "unavailable") return err(result.error);
    const count = result.ok ? codeLines(result.value).length : null;
    lineCounts.set(key, count);
    return ok(count);
  }
}

export function computeCoverage(claims: Claim[], changed: PullRequestFile[]): Coverage {
  const cited = new Set(claims.flatMap((claim) => claim.references.map((reference) => reference.file)));
  const changedFiles = [...new Set(changed.map((file) => file.path))];
  const coveredFiles = [...new Set(changed.filter((file) =>
    cited.has(file.path) || (file.previousPath !== undefined && cited.has(file.previousPath)),
  ).map((file) => file.path))];
  return { coveredFiles, changedFiles, ratio: changedFiles.length ? coveredFiles.length / changedFiles.length : 1 };
}

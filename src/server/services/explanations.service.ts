import { CheckCache, fingerprint } from "../repositories/check-cache.js";
import type { CodeReference, Coverage, ExplanationFile, Revision, RevisionCheck } from "../../shared/explanation.js";
import { codeLines, revisionClaims, sameCodeReference } from "../domain/explanation.js";
import type { GitHubError, PullRequestDetail } from "../domain/github.js";
import { compareRevisions, type RevisionDifference } from "../domain/revision-diff.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";
import { CheckService } from "./check.service.js";
import type { Promotion, PullRequestContext } from "./pull-request-context.service.js";
import type { WatchedRepoError, WatchedRepos } from "./watched-repos.service.js";

export type ExplanationError = WatchedRepoError
  | { kind: "pr-not-found" }
  | { kind: "code-not-found" }
  | { kind: "explanation-pr-mismatch" }
  | { kind: "explanation-not-found" }
  | { kind: "revision-not-found" }
  | { kind: "explanation-unreadable"; reason: string };

export interface CheckedRevision extends RevisionCheck {
  revision: number;
}

export interface ExplanationView {
  pullRequest: PullRequestDetail;
  explanation: ExplanationFile | null;
  coverage: Coverage | null;
  check: CheckedRevision | null;
  checks: CheckedRevision[];
  revision: number | null;
  newerCommits: boolean;
  promotion?: Promotion;
  mixedPurpose?: true;
  unappliedSuggestions?: Revision["unappliedSuggestions"];
}

export class ExplanationsService {
  constructor(
    private readonly watchedRepos: Pick<WatchedRepos, "find">,
    private readonly github: GitHubGateway,
    private readonly files: Pick<FileExplanationRepository, "get">,
    private readonly checker: CheckService,
    private readonly context: Pick<PullRequestContext, "promotion" | "suggestions">,
    private readonly cache: CheckCache,
  ) {}

  async preview(repo: string, number: number) {
    const watched = await this.watchedRepos.find(repo);
    if (!watched.ok) return null;
    const { id, baseBranch } = watched.value;
    const explanation = await this.files.get(id, number).catch(() => null);
    if (!explanation) return null;
    const saved = await this.cache.preview(fingerprint([id, number]), fingerprint([baseBranch, explanation]));
    if (!saved) return null;
    const { checks, pullRequest, unappliedSuggestions } = saved;
    const check = checks.at(-1);
    return { explanation, checks, check, coverage: check?.coverage, pullRequest, unappliedSuggestions };
  }

  async get(repo: string, number: number, revisionNumber?: number): Promise<Result<ExplanationView, ExplanationError>> {
    const loaded = await this.load(repo, number);
    if (!loaded.ok) return loaded;
    const { repository, pullRequest, explanation, watchedBase } = loaded.value;
    const promotion = await this.context.promotion(repository, pullRequest, watchedBase);
    if (!promotion.ok) return err(githubError(promotion.error, "pr-not-found"));
    const key = fingerprint([repository, number]);
    if (promotion.value) {
      await this.cache.savePreview(key, null);
      return ok({
        pullRequest, promotion: promotion.value, explanation: null, coverage: null,
        check: null, checks: [], revision: null, newerCommits: false,
      });
    }
    const checked = await this.checkRevisions(repository, pullRequest, explanation, true);
    if (!checked.ok) return checked;
    const checks = checked.value;
    const passedRevisions = explanation?.revisions.filter((_, index) => checks[index]?.passed) ?? [];
    const selected = revisionNumber === undefined ? passedRevisions.at(-1)
      : passedRevisions.find((revision) => revision.number === revisionNumber);
    if (revisionNumber !== undefined && !selected) return err({ kind: "revision-not-found" });
    const check = selected ? checks.find(({ revision }) => revision === selected.number) ?? null : checks.at(-1) ?? null;
    const suggestions = selected ? await this.context.suggestions(repository, number) : null;
    if (revisionNumber === undefined) {
      await this.cache.savePreview(key, explanation && selected && checks.every(check => check.passed) ? {
        source: fingerprint([watchedBase, explanation]),
        pullRequest: { headSha: pullRequest.headSha },
        checks,
        ...(suggestions?.ok ? { unappliedSuggestions: suggestions.value } : {}),
      } : null);
    }
    return ok({
      pullRequest,
      explanation: explanation && passedRevisions.length ? { ...explanation, revisions: passedRevisions } : null,
      coverage: check?.passed ? check.coverage : null,
      check,
      checks,
      revision: selected?.number ?? null,
      newerCommits: selected !== undefined && selected.commit !== pullRequest.headSha,
      ...(selected?.mixedPurpose ? { mixedPurpose: true as const } : {}),
      ...(suggestions?.ok ? { unappliedSuggestions: suggestions.value } : {}),
    });
  }

  async diff(repo: string, number: number, from: number, to: number): Promise<Result<RevisionDifference, ExplanationError>> {
    const view = await this.get(repo, number);
    if (!view.ok) return view;
    const revisions = view.value.explanation?.revisions;
    const before = revisions?.find(({ number }) => number === from);
    const after = revisions?.find(({ number }) => number === to);
    return before && after ? ok(compareRevisions(before, after)) : err({ kind: "revision-not-found" });
  }

  async check(
    repo: string, number: number, explanation: ExplanationFile,
  ): Promise<Result<{ passed: boolean; checks: CheckedRevision[] }, ExplanationError>> {
    if (explanation.repository.toLowerCase() !== repo.toLowerCase() || explanation.pullRequest !== number) {
      return err({ kind: "explanation-pr-mismatch" });
    }
    const found = await this.findPullRequest(repo, number);
    if (!found.ok) return found;
    const { repository, pullRequest } = found.value;
    const checks = await this.checkRevisions(repository, pullRequest, explanation);
    if (!checks.ok) return checks;
    return ok({ passed: checks.value.every(({ passed }) => passed), checks: checks.value });
  }

  async checkRevisions(
    repository: string, pullRequest: PullRequestDetail, explanation: ExplanationFile | null, reuseChecks = false,
  ): Promise<Result<CheckedRevision[], ExplanationError>> {
    let commits: ReturnType<GitHubGateway["getPullRequestCommits"]> | undefined;
    const loadCommits = () => commits ??= this.github.getPullRequestCommits(repository, pullRequest.number);
    const checks: CheckedRevision[] = [];
    for (const revision of explanation?.revisions ?? []) {
      const check = await this.checker.check(repository, pullRequest, revision, reuseChecks ? loadCommits : undefined);
      if (!check.ok) return err(githubError(check.error, "pr-not-found"));
      checks.push({ ...check.value, revision: revision.number });
    }
    return ok(checks);
  }

  async code(repo: string, number: number, reference: CodeReference): Promise<Result<string, ExplanationError>> {
    const loaded = await this.load(repo, number);
    if (!loaded.ok) return loaded;
    const { repository, pullRequest, explanation } = loaded.value;
    if (!explanation) return err({ kind: "code-not-found" });
    return this.citedCode(repository, pullRequest, explanation, reference);
  }

  async file(repo: string, number: number): Promise<Result<ExplanationFile, ExplanationError>> {
    const loaded = await this.load(repo, number);
    if (!loaded.ok) return loaded;
    return loaded.value.explanation ? ok(loaded.value.explanation) : err({ kind: "explanation-not-found" });
  }

  async citedCode(
    repository: string, pullRequest: PullRequestDetail, explanation: ExplanationFile, reference: CodeReference,
  ): Promise<Result<string, ExplanationError>> {
    const claimed = await this.claimAllowsCode(repository, pullRequest, explanation, reference);
    if (!claimed.ok) return claimed;
    if (!claimed.value) {
      const diagram = await this.diagramAllowsCode(repository, pullRequest, explanation, reference);
      if (!diagram.ok) return diagram;
      if (!diagram.value) return err({ kind: "code-not-found" });
    }

    const fetched = await this.github.getFileAtCommit(repository, reference.file, reference.commit);
    if (!fetched.ok) return err(githubError(fetched.error, "code-not-found"));
    const lines = codeLines(fetched.value);
    if (reference.endLine > lines.length) return err({ kind: "code-not-found" });
    return ok(lines.slice(reference.startLine - 1, reference.endLine).join("\n"));
  }

  private async claimAllowsCode(
    repository: string, pullRequest: PullRequestDetail, explanation: ExplanationFile, reference: CodeReference,
  ): Promise<Result<boolean, ExplanationError>> {
    const revisions = explanation.revisions.filter((revision) => revisionClaims(revision).some((claim) =>
      claim.references.some((item) => sameCodeReference(item, reference)),
    ));
    if (revisions.length === 0) return ok(false);
    const commits = await this.github.getPullRequestCommits(repository, pullRequest.number);
    if (!commits.ok) return err(githubError(commits.error, "pr-not-found"));
    const position = commits.value.indexOf(reference.commit);
    if (position >= 0 && revisions.some(({ commit }) => position <= commits.value.indexOf(commit))) return ok(true);

    if (reference.commit !== pullRequest.baseSha) return ok(false);
    const revision = revisions.findLast(({ commit }) => commits.value.includes(commit));
    if (!revision) return ok(false);
    const files = await this.github.getChangedFiles(repository, pullRequest, revision.commit);
    if (!files.ok) return err(githubError(files.error, "code-not-found"));
    return ok(files.value.some((file) => file.path === reference.file || file.previousPath === reference.file));
  }

  private async diagramAllowsCode(
    repository: string, pullRequest: PullRequestDetail, explanation: ExplanationFile, reference: CodeReference,
  ): Promise<Result<boolean, ExplanationError>> {
    for (const revision of explanation.revisions) {
      if (!revision.blocks.some((block) => block.diagrams?.length)) continue;
      const checked = await this.checker.check(repository, pullRequest, revision);
      if (!checked.ok) return err(githubError(checked.error, "pr-not-found"));
      if (!checked.value.passed) continue;
      const cited = checked.value.diagrams?.some(({ slides }) => slides.some(({ nodes, edges }) =>
        [...nodes, ...edges].some(({ references, afterReferences }) =>
          references.some((item) => sameCodeReference(item, reference))
          || afterReferences?.some((item) => sameCodeReference(item, reference))),
      ));
      if (cited) return ok(true);
    }
    return ok(false);
  }

  private async load(repo: string, number: number): Promise<Result<{
    repository: string; pullRequest: PullRequestDetail; explanation: ExplanationFile | null; watchedBase: string;
  }, ExplanationError>> {
    const found = await this.findPullRequest(repo, number);
    if (!found.ok) return found;
    const { repository } = found.value;
    try {
      const explanation = await this.files.get(repository, number);
      return ok({ ...found.value, explanation });
    } catch (error) {
      return err({ kind: "explanation-unreadable", reason: error instanceof Error ? error.message : String(error) });
    }
  }

  private async findPullRequest(repo: string, number: number): Promise<Result<{
    repository: string; pullRequest: PullRequestDetail; watchedBase: string;
  }, ExplanationError>> {
    const watched = await this.watchedRepos.find(repo);
    if (!watched.ok) return watched;
    const repository = watched.value.id;
    const pr = await this.github.getPullRequest(repository, number);
    return pr.ok
      ? ok({ repository, pullRequest: pr.value, watchedBase: watched.value.baseBranch })
      : err(githubError(pr.error, "pr-not-found"));
  }
}

function githubError(error: GitHubError, notFound: "pr-not-found" | "code-not-found"): ExplanationError {
  return error.kind === "not-found" ? { kind: notFound } : { kind: "github-unavailable", message: error.message };
}

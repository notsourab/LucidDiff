import { randomUUID } from "node:crypto";
import type { ExplanationFile, Revision } from "../../shared/explanation.js";
import { parseRevision } from "../domain/explanation.js";
import type { GitHubError, PullRequestDetail } from "../domain/github.js";
import type { WatchedRepo } from "../domain/watched-repo.js";
import type { BuilderGateway } from "../gateways/builder.gateway.js";
import { withGitWorktree } from "../gateways/git-worktree.gateway.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { BUILD_PROCEDURE } from "../procedures/build.js";
import { CHALLENGE_PROCEDURE } from "../procedures/challenge.js";
import type { BuilderSettings, FileBuilderSettingsRepository } from "../repositories/builder-settings.repository.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";
import type { CheckService } from "./check.service.js";
import type { WatchedRepoError, WatchedRepos } from "./watched-repos.service.js";

type BuildState = "preparing" | "building" | "checking" | "challenging" | "complete" | "failed" | "skipped";

export interface BuildProgress {
  id: string;
  headSha: string;
  state: BuildState;
  revision?: number;
  error?: string;
}

interface TrackedBuild {
  repo: string;
  pullRequest: number;
  progress: BuildProgress;
}

interface BuildTarget {
  repo: WatchedRepo;
  pullRequest: PullRequestDetail;
}

export class BuildRequestError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export class BuildsService {
  private readonly shutdown = new AbortController();
  private readonly builds = new Map<string, TrackedBuild>();
  private readonly active = new Map<string, { progress: BuildProgress; done: Promise<void> }>();

  constructor(
    private readonly repos: Pick<WatchedRepos, "find">,
    private readonly github: GitHubGateway,
    private readonly explanations: FileExplanationRepository,
    private readonly check: CheckService,
    private readonly settings: FileBuilderSettingsRepository,
    private readonly builder: BuilderGateway,
  ) {}

  async estimate(repoId: string, pullRequestNumber: number) {
    const { repo, pullRequest } = await this.target(repoId, pullRequestNumber);
    const explanation = await this.explanations.get(repo.id, pullRequestNumber);
    const headSha = pullRequest.headSha;
    const skip = explanation?.revisions.some((revision) => revision.commit === headSha) ?? false;
    if (skip) return { headSha, changedFiles: 0, changedLines: 0, estimatedTokens: 0, skip };

    const files = await this.github.getChangedFiles(repo.id, pullRequest, headSha);
    if (!files.ok) throw fromGitHub(files.error);
    const patches = files.value.map((file) => file.patch ?? "");
    const changedLines = patches.reduce(
      (sum, patch) => sum + patch.split("\n").filter((line) => /^[+-]/.test(line)).length,
      0,
    );
    // The diff is a lower bound. Include the procedure, PR description and room for per-file context.
    const characters = patches.reduce((sum, patch) => sum + patch.length, 0);
    const estimatedTokens = Math.ceil((BUILD_PROCEDURE.length + pullRequest.description.length + characters) / 4)
      + 200 * files.value.length;
    return { headSha, changedFiles: files.value.length, changedLines, estimatedTokens, skip };
  }

  async start(repoId: string, pullRequestNumber: number, estimatedHead: string): Promise<BuildProgress> {
    const target = await this.target(repoId, pullRequestNumber);
    const { repo, pullRequest } = target;
    if (estimatedHead !== pullRequest.headSha) {
      throw new BuildRequestError("head-changed", "The PR has newer commits. Estimate the Build again.");
    }
    const key = `${repo.id.toLowerCase()}#${pullRequestNumber}`;
    const running = this.active.get(key);
    if (running) {
      if (running.progress.headSha === estimatedHead) return running.progress;
      throw new BuildRequestError("build-in-progress", "A Build for this PR is already in progress.");
    }
    if (this.shutdown.signal.aborted) {
      throw new BuildRequestError("build-in-progress", "agentWatch is shutting down.");
    }

    const progress: BuildProgress = { id: randomUUID(), headSha: estimatedHead, state: "preparing" };
    this.builds.set(progress.id, { repo: repo.id.toLowerCase(), pullRequest: pullRequestNumber, progress });
    this.trimHistory();
    // Reserve the PR before reading its file, so a prior Build cannot finish between the read and reservation.
    const explanation = this.explanations.get(repo.id, pullRequestNumber);
    const done = this.build(target, progress, explanation).finally(() => this.active.delete(key));
    this.active.set(key, { progress, done });
    await explanation.catch(() => undefined);
    return progress;
  }

  progress(repoId: string, pullRequestNumber: number, id: string): BuildProgress | undefined {
    const tracked = this.builds.get(id);
    if (tracked?.repo === repoId.toLowerCase() && tracked.pullRequest === pullRequestNumber) return tracked.progress;
    return undefined;
  }

  async close(): Promise<void> {
    this.shutdown.abort();
    await Promise.all([...this.active.values()].map(({ done }) => done));
  }

  private async target(repoId: string, number: number): Promise<BuildTarget> {
    const repo = await this.repos.find(repoId);
    if (!repo.ok) throw fromWatchedRepo(repo.error);
    const pullRequest = await this.github.getPullRequest(repo.value.id, number);
    if (!pullRequest.ok) throw fromGitHub(pullRequest.error);
    return { repo: repo.value, pullRequest: pullRequest.value };
  }

  private async build(
    { repo, pullRequest }: BuildTarget,
    progress: BuildProgress,
    loadedExplanation: Promise<ExplanationFile | null>,
  ): Promise<void> {
    try {
      const explanation = await loadedExplanation;
      const existing = explanation?.revisions.find((revision) => revision.commit === pullRequest.headSha);
      if (existing) {
        Object.assign(progress, { state: "skipped", revision: existing.number });
        return;
      }
      const settings = await this.settings.load();
      const revisions = explanation?.revisions ?? [];
      const revisionNumber = (revisions.at(-1)?.number ?? 0) + 1;
      const signal = this.shutdown.signal;
      const changedFiles = await this.github.getChangedFiles(repo.id, pullRequest, pullRequest.headSha);
      if (!changedFiles.ok) throw fromGitHub(changedFiles.error);
      const revision = await withGitWorktree({
        repository: repo.id,
        clonePath: settings.clonePaths[repo.id.toLowerCase()] ?? null,
        headSha: pullRequest.headSha,
        fetchRef: `refs/pull/${pullRequest.number}/head`,
        signal,
      }, async (worktreePath) => {
        signal.throwIfAborted();
        progress.state = "building";
        const returned = await this.builder.build({
          procedure: BUILD_PROCEDURE,
          repository: repo.id,
          pullRequest,
          baseBranch: repo.baseBranch,
          changedFiles: changedFiles.value,
          previousRevision: null,
          revisionNumber,
          worktreePath,
          signal,
        }, settings);
        progress.state = "checking";
        const parsed = parseRevision(returned);
        if (!parsed || parsed.number !== revisionNumber || parsed.commit !== pullRequest.headSha) {
          throw new Error("The builder did not produce a valid Revision for the requested commit and number.");
        }
        for (const risk of parsed.risks) risk.challenged = false;
        const checked = await this.check.check(repo.id, pullRequest, parsed);
        if (!checked.ok) throw fromGitHub(checked.error);
        if (!checked.value.passed) throw new Error("The Revision failed its Check and was discarded.");
        await this.challenge(parsed, repo.id, pullRequest, worktreePath, settings, progress);
        return parsed;
      });
      signal.throwIfAborted();
      await this.explanations.save({
        schemaVersion: 1,
        repository: repo.id,
        pullRequest: pullRequest.number,
        revisions: [...revisions, revision],
      });
      Object.assign(progress, { state: "complete", revision: revision.number });
    } catch (error) {
      Object.assign(progress, {
        state: "failed",
        error: this.shutdown.signal.aborted ? "The Build stopped when agentWatch closed." :
          error instanceof Error ? error.message : "The Build failed.",
      });
    }
  }

  private async challenge(
    revision: Revision,
    repository: string,
    { number, headSha }: PullRequestDetail,
    worktreePath: string,
    settings: BuilderSettings,
    progress: BuildProgress,
  ): Promise<void> {
    const highRisks = revision.risks.filter(({ severity }) => severity === "high");
    if (!highRisks.length) return;
    progress.state = "challenging";
    const refuted = new Set<string>();
    for (const risk of highRisks) {
      const signal = this.shutdown.signal;
      signal.throwIfAborted();
      if (!this.builder.challenge) throw new Error("The configured builder cannot Challenge high-severity Risks.");
      const outcome = await this.builder.challenge({
        procedure: CHALLENGE_PROCEDURE,
        repository,
        pullRequest: { number, headSha },
        risk,
        model: settings.challengeModel,
        worktreePath,
        signal,
      }, settings);
      if (typeof outcome !== "object" || outcome === null || !("refuted" in outcome)
        || typeof outcome.refuted !== "boolean") {
        throw new Error("The builder did not produce a valid Challenge verdict.");
      }
      if (outcome.refuted) refuted.add(risk.id);
      else risk.challenged = true;
    }
    revision.risks = revision.risks.filter(({ id }) => !refuted.has(id));
    for (const { diagram } of revision.blocks) {
      for (const item of [...diagram?.elements ?? [], ...diagram?.relations ?? []]) {
        item.claimIds = item.claimIds.filter((id) => !refuted.has(id));
      }
    }
  }

  private trimHistory(): void {
    if (this.builds.size <= 200) return;
    for (const [id, tracked] of this.builds) {
      if (["complete", "failed", "skipped"].includes(tracked.progress.state)) this.builds.delete(id);
      if (this.builds.size <= 200) break;
    }
  }
}

function fromGitHub(error: GitHubError): BuildRequestError {
  return error.kind === "not-found"
    ? new BuildRequestError("pr-not-found", "No such PR is visible to your GitHub login.")
    : new BuildRequestError("github-unavailable", error.message);
}

function fromWatchedRepo(error: WatchedRepoError): BuildRequestError {
  switch (error.kind) {
    case "not-watched":
      return new BuildRequestError(error.kind, "That repository is not watched.");
    case "github-unavailable":
      return new BuildRequestError(error.kind, error.message);
    default:
      return new BuildRequestError(error.kind, "agentWatch could not find the watched repository.");
  }
}

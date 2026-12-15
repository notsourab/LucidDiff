import { randomUUID } from "node:crypto";
import type { CodebaseMap } from "../../shared/codebase-map.js";
import type { ExplanationFile, Revision } from "../../shared/explanation.js";
import { checkChangeBlocks } from "../domain/change-blocks.js";
import { parseRevision } from "../domain/explanation.js";
import type { GitHubError, PullRequestDetail, PullRequestFile } from "../domain/github.js";
import type { WatchedRepo } from "../domain/watched-repo.js";
import type { BuilderGateway } from "../gateways/builder.gateway.js";
import { withGitWorktree } from "../gateways/git-worktree.gateway.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { BUILD_PROCEDURE, STANDALONE_DIAGRAMS } from "../procedures/build.js";
import { CHANGE_DIAGRAMS_PROCEDURE } from "../procedures/change-diagrams.js";
import { CHALLENGE_PROCEDURE } from "../procedures/challenge.js";
import type { BuilderSettings, FileBuilderSettingsRepository } from "../repositories/builder-settings.repository.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";
import type { CheckService } from "./check.service.js";
import type { OpenedExplanationsService } from "./opened-explanations.service.js";
import { linkedGitHubIssue } from "./linked-issue.js";
import { isPromotion, type PullRequestContext } from "./pull-request-context.service.js";
import type { WatchedRepoError, WatchedRepos } from "./watched-repos.service.js";

type BuildState = "preparing" | "building" | "checking" | "challenging" | "complete" | "failed" | "skipped";

export interface BuildProgress {
  id: string;
  headSha: string;
  state: BuildState;
  revision?: number;
  importId?: string;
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

interface BuildPlan {
  previousRevision: Revision | null;
  newCommits: string[];
  changedFiles: PullRequestFile[];
}

export class BuildRequestError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export class BuildsService {
  private readonly shutdown = new AbortController();
  private readonly builds = new Map<string, TrackedBuild>();
  private readonly active = new Map<string, { progress: BuildProgress; done: Promise<void>; fullRebuild: boolean }>();

  constructor(
    private readonly repos: Pick<WatchedRepos, "find">,
    private readonly github: GitHubGateway,
    private readonly explanations: FileExplanationRepository,
    private readonly check: CheckService,
    private readonly settings: FileBuilderSettingsRepository,
    private readonly builder: BuilderGateway,
    private readonly mapSnapshot?: (repo: string, branch: string, commit: string) => Promise<CodebaseMap | null>,
    private readonly opened?: Pick<OpenedExplanationsService, "checkedAtHead">,
    private readonly context?: Pick<PullRequestContext, "suggestions">,
  ) {}

  async estimate(repoId: string, pullRequestNumber: number, fullRebuild = false) {
    const target = await this.target(repoId, pullRequestNumber);
    const { repo, pullRequest } = target;
    const explanation = await this.explanations.get(repo.id, pullRequestNumber);
    const headSha = pullRequest.headSha;
    const existing = this.existing(target, explanation, fullRebuild);
    if (existing) {
      return { headSha, changedFiles: 0, changedLines: 0, estimatedTokens: 0, skip: true, mode: "full", ...existing };
    }

    const plan = await this.plan(target, fullRebuild ? null : explanation?.revisions.at(-1) ?? null);
    const patches = plan.changedFiles.map((file) => file.patch ?? "");
    const changedLines = patches.reduce(
      (sum, patch) => sum + patch.split("\n").filter((line) => /^[+-]/.test(line)).length,
      0,
    );
    // Include the diff and approximate the fresh analysis needed for each changed file.
    const characters = patches.reduce((sum, patch) => sum + patch.length, 0);
    const map = await this.mapSnapshot?.(repo.id, repo.baseBranch, pullRequest.baseSha);
    const mapCharacters = map ? JSON.stringify(map).length + CHANGE_DIAGRAMS_PROCEDURE.length : 0;
    const estimatedTokens = Math.ceil((BUILD_PROCEDURE.length + STANDALONE_DIAGRAMS.length + pullRequest.description.length + characters + mapCharacters) / 4)
      + 200 * plan.changedFiles.length;
    return {
      headSha, changedFiles: plan.changedFiles.length, changedLines, estimatedTokens, skip: false,
      mode: plan.previousRevision ? "incremental" : "full",
    };
  }

  async start(repoId: string, pullRequestNumber: number, estimatedHead: string, fullRebuild = false, buildId: string = randomUUID()): Promise<BuildProgress> {
    const target = await this.target(repoId, pullRequestNumber);
    const { repo, pullRequest } = target;
    if (estimatedHead !== pullRequest.headSha) {
      throw new BuildRequestError("head-changed", "The PR has newer commits. Estimate the Build again.");
    }
    const key = `${repo.id.toLowerCase()}#${pullRequestNumber}`;
    const running = this.active.get(key);
    if (running) {
      if (running.progress.headSha === estimatedHead && running.fullRebuild === fullRebuild) return running.progress;
      throw new BuildRequestError("build-in-progress", "A Build for this PR is already in progress.");
    }
    if (this.shutdown.signal.aborted) {
      throw new BuildRequestError("build-in-progress", "LucidDiff is shutting down.");
    }

    if (this.builds.has(buildId)) {
      throw new BuildRequestError("build-in-progress", "This Build ID has already been used.");
    }
    const progress: BuildProgress = { id: buildId, headSha: estimatedHead, state: "preparing" };
    this.builds.set(progress.id, { repo: repo.id.toLowerCase(), pullRequest: pullRequestNumber, progress });
    this.trimHistory();
    // Reserve the PR before reading its file, so a prior Build cannot finish between the read and reservation.
    const explanation = this.explanations.get(repo.id, pullRequestNumber);
    const done = this.build(target, progress, explanation, fullRebuild).finally(() => this.active.delete(key));
    this.active.set(key, { progress, done, fullRebuild });
    await explanation.catch(() => undefined);
    return progress;
  }

  progress(repoId: string, pullRequestNumber: number, id: string): BuildProgress | undefined {
    const tracked = this.builds.get(id);
    if (tracked?.repo === repoId.toLowerCase() && tracked.pullRequest === pullRequestNumber) return tracked.progress;
    return undefined;
  }

  isBusy(repoId: string, pullRequestNumber: number): boolean {
    return this.active.has(`${repoId.toLowerCase()}#${pullRequestNumber}`);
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
    if (isPromotion(pullRequest.value, repo.value.baseBranch)) {
      throw new BuildRequestError("promotion-pr", "This promotion PR is explained by the feature PRs it carries.");
    }
    return { repo: repo.value, pullRequest: pullRequest.value };
  }

  private existing(
    { repo, pullRequest }: BuildTarget, explanation: ExplanationFile | null, fullRebuild: boolean,
  ): { revision: number; importId?: string } | undefined {
    if (fullRebuild) return undefined;
    const local = explanation?.revisions.findLast(({ commit }) => commit === pullRequest.headSha);
    if (local) return { revision: local.number };
    const opened = this.opened?.checkedAtHead(repo.id, pullRequest.number, pullRequest.headSha);
    return opened ? { revision: opened.revision.number, importId: opened.importId } : undefined;
  }

  private async plan({ repo, pullRequest }: BuildTarget, previousRevision: Revision | null): Promise<BuildPlan> {
    if (previousRevision) {
      const listed = await this.github.getPullRequestCommits(repo.id, pullRequest.number);
      if (!listed.ok) throw fromGitHub(listed.error);
      const previous = listed.value.indexOf(previousRevision.commit);
      const current = listed.value.indexOf(pullRequest.headSha);
      if (previous >= 0 && current > previous) {
        const comparison = await this.github.compareCommits(repo.id, previousRevision.commit, pullRequest.headSha);
        if (!comparison.ok && comparison.error.kind !== "not-found") throw fromGitHub(comparison.error);
        if (comparison.ok && comparison.value.descendant) {
          const newCommits = listed.value.slice(previous + 1, current + 1)
            .filter((commit) => comparison.value.commits.includes(commit));
          if (newCommits.at(-1) === pullRequest.headSha) {
            return { previousRevision, newCommits, changedFiles: comparison.value.files };
          }
        }
      }
    }
    const changed = await this.github.getChangedFiles(repo.id, pullRequest, pullRequest.headSha);
    if (!changed.ok) throw fromGitHub(changed.error);
    return { previousRevision: null, newCommits: [], changedFiles: changed.value };
  }

  private async build(
    target: BuildTarget,
    progress: BuildProgress,
    loadedExplanation: Promise<ExplanationFile | null>,
    fullRebuild: boolean,
  ): Promise<void> {
    try {
      const { repo, pullRequest } = target;
      const explanation = await loadedExplanation;
      const existing = this.existing(target, explanation, fullRebuild);
      if (existing) {
        Object.assign(progress, { state: "skipped", ...existing });
        return;
      }
      const settings = await this.settings.load();
      const revisions = explanation?.revisions ?? [];
      const revisionNumber = (revisions.at(-1)?.number ?? 0) + 1;
      const signal = this.shutdown.signal;
      const plan = await this.plan(target, fullRebuild ? null : revisions.at(-1) ?? null);
      const map = await this.mapSnapshot?.(repo.id, repo.baseBranch, pullRequest.baseSha);
      const linkedIssue = await linkedGitHubIssue(this.github, repo.id, pullRequest.description);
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
          procedure: BUILD_PROCEDURE + STANDALONE_DIAGRAMS + (map ? CHANGE_DIAGRAMS_PROCEDURE : ""),
          ...(map ? { map } : {}),
          ...(linkedIssue ? { linkedIssue } : {}),
          repository: repo.id,
          pullRequest,
          baseBranch: repo.baseBranch,
          ...plan,
          revisionNumber,
          worktreePath,
          signal,
        }, settings);
        progress.state = "checking";
        const parsed = parseRevision(returned);
        if (!parsed || parsed.number !== revisionNumber || parsed.commit !== pullRequest.headSha) {
          throw new Error("The builder did not produce a valid Revision for the requested commit and number.");
        }
        if (parsed.blocks.some(block => block.diagrams?.some(slide => slide.mapCommit !== map?.commit)
          || (!map && block.diagram?.elements.some(element => element.componentId)))) {
          throw new Error("The builder referenced a map outside this PR’s base commit. Use a standalone diagram instead.");
        }
        if (linkedIssue) parsed.issue = linkedIssue;
        else if (parsed.issue.source === "pr-description" || new URL(parsed.issue.url).hostname === "github.com") {
          parsed.issue = { source: "pr-description", title: pullRequest.title, body: pullRequest.description };
        }
        for (const risk of parsed.risks) risk.challenged = false;
        const checked = await this.check.check(repo.id, pullRequest, parsed);
        if (!checked.ok) throw fromGitHub(checked.error);
        if (!checked.value.passed) {
          const claim = checked.value.claims.find(item => !item.passed);
          const reason = checked.value.problems[0] ?? (claim && `Claim ${claim.id} — ${claim.reasons[0]}`);
          throw new Error("The Revision failed its Check and was discarded." + (reason ? " " + reason : ""));
        }
        checkChangeBlocks(parsed, checked.value.coverage.changedFiles, pullRequest.description);
        await this.challenge(parsed, repo.id, pullRequest, worktreePath, settings, progress);
        return parsed;
      });
      signal.throwIfAborted();
      const suggestions = await this.context?.suggestions(repo.id, pullRequest.number);
      revision.unappliedSuggestions = suggestions?.ok ? suggestions.value : { count: 0, links: [] };
      const saved = await this.explanations.update<Pick<BuildProgress, "state" | "revision">>(repo.id, pullRequest.number, (current) => {
        const history = current?.revisions ?? [];
        const matches = this.existing(target, current, fullRebuild);
        if (matches) return { result: { state: "skipped", ...matches } };
        const numbered = { ...revision, number: (history.at(-1)?.number ?? 0) + 1 };
        return {
          explanation: {
            schemaVersion: 1,
            repository: repo.id,
            pullRequest: pullRequest.number,
            revisions: [...history, numbered],
          },
          result: { state: "complete", revision: numbered.number },
        };
      });
      Object.assign(progress, saved);
    } catch (error) {
      Object.assign(progress, {
        state: "failed",
        error: this.shutdown.signal.aborted ? "The Build stopped when LucidDiff closed." :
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
      return new BuildRequestError(error.kind, "LucidDiff could not find the watched repository.");
  }
}

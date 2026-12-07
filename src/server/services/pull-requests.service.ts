import { NOT_YET_EXPLAINED, type ExplanationStatus } from "../domain/explanation.js";
import type { PullRequest } from "../domain/github.js";
import type { WatchedRepo } from "../domain/watched-repo.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { WatchedReposService } from "./watched-repos.service.js";

export type PullRequestListState = "open" | "merged";

export interface ListedPullRequest {
  pullRequest: PullRequest;
  explanation: ExplanationStatus;
}

export interface PullRequestList {
  watchedRepo: WatchedRepo;
  state: PullRequestListState;
  pullRequests: ListedPullRequest[];
}

export type PullRequestListError =
  | { kind: "not-watched" }
  | { kind: "github-unavailable"; message: string };

const LIMITS: Record<PullRequestListState, number> = { open: 100, merged: 50 };

/** The PRs of a Watched repo that a Reviewer chooses from. */
export class PullRequestsService {
  constructor(
    private readonly watchedRepos: WatchedReposService,
    private readonly github: GitHubGateway,
  ) {}

  /**
   * Open PRs are those waiting for review: not drafts, merging into the Base branch,
   * most recently updated first. Merged PRs are most recently merged first.
   */
  async list(repoId: string, state: PullRequestListState): Promise<Result<PullRequestList, PullRequestListError>> {
    const watchedRepo = await this.watchedRepos.find(repoId);
    if (!watchedRepo) return err({ kind: "not-watched" });

    const fetched = await this.github.listPullRequests(watchedRepo.id, {
      state,
      baseBranch: watchedRepo.baseBranch,
      limit: LIMITS[state],
    });
    if (!fetched.ok) {
      const message =
        fetched.error.kind === "not-found"
          ? `${watchedRepo.id} is no longer visible to your GitHub login`
          : fetched.error.message;
      return err({ kind: "github-unavailable", message });
    }

    const pullRequests = fetched.value
      .filter((pr) => state === "merged" || !pr.isDraft)
      .sort(state === "open" ? byNewest((pr) => pr.updatedAt) : byNewest((pr) => pr.mergedAt ?? ""))
      .map((pullRequest) => ({ pullRequest, explanation: NOT_YET_EXPLAINED }));
    return ok({ watchedRepo, state, pullRequests });
  }
}

function byNewest(key: (pr: PullRequest) => string) {
  return (a: PullRequest, b: PullRequest) => key(b).localeCompare(key(a));
}

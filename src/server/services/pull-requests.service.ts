import { NOT_YET_EXPLAINED, type ExplanationStatus } from "../domain/explanation.js";
import type { PullRequest } from "../domain/github.js";
import type { WatchedRepo } from "../domain/watched-repo.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { WatchedRepoError, WatchedRepos } from "./watched-repos.service.js";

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

export type PullRequestListError = WatchedRepoError;

/** The PRs of a Watched repo that a Reviewer chooses from. */
export interface PullRequests {
  /**
   * Open PRs are those waiting for review: not drafts, merging into the Base branch,
   * most recently updated first. Merged PRs are most recently merged first.
   */
  list(repoId: string, state: PullRequestListState): Promise<Result<PullRequestList, PullRequestListError>>;
}

const LIMITS: Record<PullRequestListState, number> = { open: 100, merged: 50 };

export class PullRequestsService implements PullRequests {
  constructor(
    private readonly watchedRepos: Pick<WatchedRepos, "find">,
    private readonly github: GitHubGateway,
  ) {}

  async list(repoId: string, state: PullRequestListState): Promise<Result<PullRequestList, PullRequestListError>> {
    const found = await this.watchedRepos.find(repoId);
    if (!found.ok) return found;
    const watchedRepo = found.value;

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

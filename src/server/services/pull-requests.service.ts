import { NOT_YET_EXPLAINED, type ExplanationStatus } from "../domain/explanation.js";
import type { PullRequest } from "../domain/github.js";
import type { WatchedRepo } from "../domain/watched-repo.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";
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

const OPEN_LIMIT = 100;
const MERGED_LIMIT = 50;
/** How many recently updated merged PRs to fetch to find the most recently merged ones. */
const MERGED_WINDOW = 100;

export class PullRequestsService implements PullRequests {
  constructor(
    private readonly watchedRepos: Pick<WatchedRepos, "find">,
    private readonly github: GitHubGateway,
    private readonly explanations: Pick<FileExplanationRepository, "get">,
  ) {}

  async list(repoId: string, state: PullRequestListState): Promise<Result<PullRequestList, PullRequestListError>> {
    const found = await this.watchedRepos.find(repoId);
    if (!found.ok) return found;
    const watchedRepo = found.value;

    const fetched = await this.github.listPullRequests(
      watchedRepo.id,
      state === "open"
        ? { state, baseBranch: watchedRepo.baseBranch, drafts: "exclude", limit: OPEN_LIMIT }
        : { state, baseBranch: watchedRepo.baseBranch, drafts: "include", limit: MERGED_WINDOW },
    );
    if (!fetched.ok) {
      const message =
        fetched.error.kind === "not-found"
          ? `${watchedRepo.id} is no longer visible to your GitHub login`
          : fetched.error.message;
      return err({ kind: "github-unavailable", message });
    }

    const chosen = state === "open" ? fetched.value : mostRecentlyMerged(fetched.value);
    const pullRequests = await Promise.all(chosen.map(async (pullRequest): Promise<ListedPullRequest> => {
      const file = await this.explanations.get(watchedRepo.id, pullRequest.number).catch(() => null);
      const latest = file?.revisions.at(-1);
      if (!latest) return { pullRequest, explanation: NOT_YET_EXPLAINED };
      const current = file?.revisions.findLast(({ commit }) => commit === pullRequest.headSha);
      return current ? {
        pullRequest,
        explanation: { state: "explained", revision: current.number, commit: current.commit, newerCommits: false },
      } : {
        pullRequest,
        explanation: { state: "not-yet-explained", revision: latest.number, commit: latest.commit, newerCommits: true },
      };
    }));
    return ok({ watchedRepo, state, pullRequests });
  }
}

/**
 * GitHub can't list PRs by merge time, so `window` holds the most recently updated merged PRs.
 * Merging updates a PR, so every PR merged at or after the window's oldest update is in the window;
 * PRs merged before it may have peers outside the window and are left out rather than listed with gaps.
 */
function mostRecentlyMerged(window: PullRequest[]): PullRequest[] {
  const oldestUpdate =
    window.length < MERGED_WINDOW ? "" : window.reduce((oldest, pr) => (pr.updatedAt < oldest ? pr.updatedAt : oldest), "~");
  return window
    .filter((pr) => (pr.mergedAt ?? "") >= oldestUpdate)
    .sort((a, b) => (b.mergedAt ?? "").localeCompare(a.mergedAt ?? ""))
    .slice(0, MERGED_LIMIT);
}

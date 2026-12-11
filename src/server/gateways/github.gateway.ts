import type { GitHubError, GitHubRepository, PullRequest } from "../domain/github.js";
import type { Result } from "../lib/result.js";

export interface PullRequestQuery {
  state: "open" | "merged";
  baseBranch: string;
  /** Whether draft PRs count toward the limit and appear in the result. */
  drafts: "include" | "exclude";
  limit: number;
}

/**
 * Read-only access to GitHub with the Teammate's own login.
 * agentWatch never writes to GitHub.
 */
export interface GitHubGateway {
  getRepository(id: string): Promise<Result<GitHubRepository, GitHubError>>;
  /** The `limit` most recently updated PRs that match the query, most recently updated first. */
  listPullRequests(
    repositoryId: string,
    query: PullRequestQuery,
  ): Promise<Result<PullRequest[], GitHubError>>;
}

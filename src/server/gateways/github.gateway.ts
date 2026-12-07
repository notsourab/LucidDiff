import type { GitHubError, GitHubRepository, PullRequest } from "../domain/github.js";
import type { Result } from "../lib/result.js";

export interface PullRequestQuery {
  state: "open" | "merged";
  baseBranch: string;
  limit: number;
}

/**
 * Read-only access to GitHub with the Teammate's own login.
 * agentWatch never writes to GitHub.
 */
export interface GitHubGateway {
  getRepository(id: string): Promise<Result<GitHubRepository, GitHubError>>;
  listPullRequests(
    repositoryId: string,
    query: PullRequestQuery,
  ): Promise<Result<PullRequest[], GitHubError>>;
}

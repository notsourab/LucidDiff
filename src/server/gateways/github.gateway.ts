import type { IssueSnapshot } from "../../shared/explanation.js";
import type { GitHubError, GitHubRepository, PullRequest, PullRequestDetail, PullRequestFile } from "../domain/github.js";
import type { Result } from "../lib/result.js";

export interface PullRequestQuery {
  state: "open" | "merged";
  baseBranch: string;
  /** Whether draft PRs count toward the limit and appear in the result. */
  drafts: "include" | "exclude";
  limit: number;
}

export interface CommitComparison {
  descendant: boolean;
  files: PullRequestFile[];
  commits: string[];
}

/**
 * Read-only access to GitHub with the Teammate's own login.
 * agentWatch never writes to GitHub.
 */
export interface GitHubGateway {
  getRepository(id: string): Promise<Result<GitHubRepository, GitHubError>>;
  getIssue?(repositoryId: string, number: number): Promise<Result<Extract<IssueSnapshot, { source: "issue" }>, GitHubError>>;
  getPullRequest(repositoryId: string, pullRequest: number): Promise<Result<PullRequestDetail, GitHubError>>;
  /** The PR's commits ordered oldest first. */
  getPullRequestCommits(repositoryId: string, pullRequest: number): Promise<Result<string[], GitHubError>>;
  getChangedFiles(repositoryId: string, pullRequest: PullRequestDetail, commit: string): Promise<Result<PullRequestFile[], GitHubError>>;
  compareCommits(repositoryId: string, before: string, after: string): Promise<Result<CommitComparison, GitHubError>>;
  getFileAtCommit(repositoryId: string, path: string, commit: string): Promise<Result<string, GitHubError>>;
  /** The `limit` most recently updated PRs that match the query, most recently updated first. */
  listPullRequests(
    repositoryId: string,
    query: PullRequestQuery,
  ): Promise<Result<PullRequest[], GitHubError>>;
}

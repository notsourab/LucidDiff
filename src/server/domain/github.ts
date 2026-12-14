/** A repository on GitHub, identified by "owner/name". */
export interface GitHubRepository {
  id: string;
  url: string;
  defaultBranch: string;
}

export type PullRequestState = "open" | "closed" | "merged";

/** A PR as GitHub reports it, independent of any Explanation. */
export interface PullRequest {
  number: number;
  title: string;
  url: string;
  author: string;
  state: PullRequestState;
  isDraft: boolean;
  baseBranch: string;
  headSha: string;
  updatedAt: string;
  mergedAt: string | null;
}

export interface PullRequestDetail extends PullRequest {
  description: string;
  baseSha: string;
  headBranch: string;
  isCrossRepository?: boolean;
}

export interface PullRequestFile {
  path: string;
  previousPath?: string;
  status?: "added" | "removed";
  stats?: { additions: number; deletions: number };
  patch?: string;
}

export type GitHubError =
  | { kind: "not-found" }
  | { kind: "unavailable"; message: string };

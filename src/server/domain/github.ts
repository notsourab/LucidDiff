/** A repository on GitHub, identified by "owner/name". */
export interface Repository {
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
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
}

export type GitHubError =
  | { kind: "not-found" }
  | { kind: "unavailable"; message: string };

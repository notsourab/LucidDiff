/** Client for the local agentWatch API. Shapes mirror src/server/http/api.ts. */

export interface WatchedRepo {
  repo: string;
  url: string;
  baseBranch: string;
}

export interface WatchedRepos {
  current: string | null;
  watchedRepos: WatchedRepo[];
}

export type PullRequestState = "open" | "merged";

export interface PullRequest {
  promotion?: boolean;
  mixedPurpose?: boolean;
  number: number;
  title: string;
  url: string;
  author: string;
  headSha: string;
  updatedAt: string;
  mergedAt: string | null;
  explanation: { state: "not-yet-explained" | "explained"; revision?: number; commit?: string; newerCommits?: boolean };
}

export interface PullRequestList {
  repo: WatchedRepo;
  state: PullRequestState;
  pullRequests: PullRequest[];
}

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const text = await response.text();
  const json: unknown = text ? JSON.parse(text) : undefined;
  if (!response.ok) {
    // SAFETY: every API error is { error: { code, message } }; both reads are optional in case one isn't.
    const error = (json as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new ApiFailure(response.status, error?.code ?? "unknown", error?.message ?? response.statusText);
  }
  // SAFETY: the local API answers each route with the shape declared above.
  return json as T;
}

export const repoPath = (repo: string) => repo.split("/").map(encodeURIComponent).join("/");

export const api = {
  watchedRepos: () => call<WatchedRepos>("GET", "/api/watched-repos"),
  watch: (repo: string, baseBranch?: string) =>
    call<WatchedRepo>("POST", "/api/watched-repos", baseBranch ? { repo, baseBranch } : { repo }),
  changeBaseBranch: (repo: string, baseBranch: string) =>
    call<WatchedRepo>("PATCH", `/api/watched-repos/${repoPath(repo)}`, { baseBranch }),
  unwatch: (repo: string) => call<void>("DELETE", `/api/watched-repos/${repoPath(repo)}`),
  select: (repo: string) => call<WatchedRepo>("PUT", "/api/current-repo", { repo }),
  pullRequests: (repo: string, state: PullRequestState) =>
    call<PullRequestList>("GET", `/api/watched-repos/${repoPath(repo)}/pull-requests?state=${state}`),
};

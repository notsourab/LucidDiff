/** A repository a Teammate has pointed agentWatch at, with the Base branch its PRs merge into. */
export interface WatchedRepo {
  id: string;
  url: string;
  baseBranch: string;
}

/** "owner/name", as GitHub allows them. */
const REPOSITORY_ID = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/(?!\.\.?$)[A-Za-z0-9._-]+$/;

export function isRepositoryId(value: unknown): value is string {
  return typeof value === "string" && REPOSITORY_ID.test(value);
}

export function isBranchName(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && value === value.trim();
}

/** GitHub repository ids are case-insensitive. */
export function sameRepository(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function findWatchedRepo(repos: WatchedRepo[], id: string): WatchedRepo | undefined {
  return repos.find((r) => sameRepository(r.id, id));
}

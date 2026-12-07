import { isBranchName, isRepositoryId, type WatchedRepo } from "../domain/watched-repo.js";
import type { ListedPullRequest, PullRequests } from "../services/pull-requests.service.js";
import type { WatchedRepoError, WatchedRepos } from "../services/watched-repos.service.js";
import { errorReply, Router, type ApiReply, type ApiRequest } from "./router.js";

export interface ApiServices {
  watchedRepos: WatchedRepos;
  pullRequests: PullRequests;
}

/** The local HTTP API. The browser app is its only caller. */
export function apiRoutes({ watchedRepos, pullRequests }: ApiServices): Router {
  return new Router()
    .on("GET", "/api/watched-repos", async () => {
      const result = await watchedRepos.list();
      if (!result.ok) return serviceErrorReply(result.error);
      return {
        status: 200,
        body: {
          current: result.value.current?.id ?? null,
          watchedRepos: result.value.watchedRepos.map(watchedRepoDto),
        },
      };
    })
    .on("POST", "/api/watched-repos", async (request) => {
      const { repo, baseBranch } = await jsonObject(request);
      if (!isRepositoryId(repo)) return invalidRepo();
      if (baseBranch !== undefined && !isBranchName(baseBranch)) return invalidBaseBranch();
      return watchedRepoReply(await watchedRepos.add(repo, baseBranch), 201);
    })
    .on("PATCH", "/api/watched-repos/:owner/:name", async (request) => {
      const { baseBranch } = await jsonObject(request);
      if (!isBranchName(baseBranch)) return invalidBaseBranch();
      return watchedRepoReply(await watchedRepos.changeBaseBranch(repoParam(request), baseBranch));
    })
    .on("DELETE", "/api/watched-repos/:owner/:name", async (request) => {
      const result = await watchedRepos.remove(repoParam(request));
      return result.ok ? { status: 204 } : serviceErrorReply(result.error);
    })
    .on("PUT", "/api/current-repo", async (request) => {
      const { repo } = await jsonObject(request);
      if (!isRepositoryId(repo)) return invalidRepo();
      return watchedRepoReply(await watchedRepos.select(repo));
    })
    .on("GET", "/api/watched-repos/:owner/:name/pull-requests", async (request) => {
      const state = request.query.get("state") ?? "open";
      if (state !== "open" && state !== "merged") {
        return errorReply(400, "invalid-state", 'state must be "open" or "merged"');
      }
      const result = await pullRequests.list(repoParam(request), state);
      if (!result.ok) return serviceErrorReply(result.error);
      return {
        status: 200,
        body: {
          repo: watchedRepoDto(result.value.watchedRepo),
          state: result.value.state,
          pullRequests: result.value.pullRequests.map(pullRequestDto),
        },
      };
    });
}

function repoParam(request: ApiRequest): string {
  return `${request.params.owner}/${request.params.name}`;
}

async function jsonObject(request: ApiRequest): Promise<Record<string, unknown>> {
  const value = await request.json();
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  // SAFETY: a non-null, non-array object; each field read from it is validated before use.
  return value as Record<string, unknown>;
}

const invalidRepo = () => errorReply(400, "invalid-repo", 'repo must be "owner/name"');
const invalidBaseBranch = () => errorReply(400, "invalid-base-branch", "baseBranch must be a branch name");

function watchedRepoReply(
  result: { ok: true; value: WatchedRepo } | { ok: false; error: WatchedRepoError },
  status = 200,
): ApiReply {
  return result.ok ? { status, body: watchedRepoDto(result.value) } : serviceErrorReply(result.error);
}

function watchedRepoDto(repo: WatchedRepo) {
  return { repo: repo.id, url: repo.url, baseBranch: repo.baseBranch };
}

function pullRequestDto({ pullRequest, explanation }: ListedPullRequest) {
  return {
    number: pullRequest.number,
    title: pullRequest.title,
    url: pullRequest.url,
    author: pullRequest.author,
    headSha: pullRequest.headSha,
    updatedAt: pullRequest.updatedAt,
    mergedAt: pullRequest.mergedAt,
    explanation,
  };
}

function serviceErrorReply(error: WatchedRepoError): ApiReply {
  switch (error.kind) {
    case "repo-not-found":
      return errorReply(404, error.kind, "No such repository is visible to your GitHub login");
    case "already-watched":
      return errorReply(409, error.kind, "That repository is already watched");
    case "not-watched":
      return errorReply(404, error.kind, "That repository is not watched");
    case "github-unavailable":
      return errorReply(502, error.kind, error.message);
    case "settings-unreadable":
      return errorReply(500, error.kind, `agentWatch can't read its settings at ${error.path}: ${error.reason}`);
    case "settings-unwritable":
      return errorReply(500, error.kind, `agentWatch can't save its settings at ${error.path}: ${error.reason}`);
  }
}

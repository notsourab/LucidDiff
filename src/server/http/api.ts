import type { WatchedRepo } from "../domain/watched-repo.js";
import type {
  ListedPullRequest,
  PullRequestListError,
  PullRequestsService,
} from "../services/pull-requests.service.js";
import type { WatchedRepoError, WatchedReposService } from "../services/watched-repos.service.js";
import { errorReply, Router, type ApiReply, type ApiRequest } from "./router.js";

export interface ApiServices {
  watchedRepos: WatchedReposService;
  pullRequests: PullRequestsService;
}

/** The local HTTP API. The browser app is its only caller. */
export function apiRoutes({ watchedRepos, pullRequests }: ApiServices): Router {
  return new Router()
    .on("GET", "/api/watched-repos", async () => {
      const view = await watchedRepos.list();
      return {
        status: 200,
        body: { current: view.current?.id ?? null, watchedRepos: view.watchedRepos.map(watchedRepoDto) },
      };
    })
    .on("POST", "/api/watched-repos", async (request) => {
      const body = asObject(await request.json());
      const result = await watchedRepos.add({ repo: body.repo, baseBranch: body.baseBranch });
      return result.ok ? { status: 201, body: watchedRepoDto(result.value) } : watchedRepoErrorReply(result.error);
    })
    .on("PATCH", "/api/watched-repos/:owner/:name", async (request) => {
      const body = asObject(await request.json());
      const result = await watchedRepos.changeBaseBranch(repoParam(request), body.baseBranch);
      return result.ok ? { status: 200, body: watchedRepoDto(result.value) } : watchedRepoErrorReply(result.error);
    })
    .on("DELETE", "/api/watched-repos/:owner/:name", async (request) => {
      const result = await watchedRepos.remove(repoParam(request));
      return result.ok ? { status: 204 } : watchedRepoErrorReply(result.error);
    })
    .on("PUT", "/api/current-repo", async (request) => {
      const result = await watchedRepos.select(asObject(await request.json()).repo);
      return result.ok ? { status: 200, body: watchedRepoDto(result.value) } : watchedRepoErrorReply(result.error);
    })
    .on("GET", "/api/watched-repos/:owner/:name/pull-requests", async (request) => {
      const state = request.query.get("state") ?? "open";
      if (state !== "open" && state !== "merged") {
        return errorReply(400, "invalid-state", 'state must be "open" or "merged"');
      }
      const result = await pullRequests.list(repoParam(request), state);
      if (!result.ok) return pullRequestErrorReply(result.error);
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

function asObject(value: unknown): Record<string, unknown> {
  // SAFETY: a non-array object's own keys are all we read, each validated by the service.
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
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

function watchedRepoErrorReply(error: WatchedRepoError): ApiReply {
  switch (error.kind) {
    case "invalid-repo":
      return errorReply(400, error.kind, 'repo must be "owner/name"');
    case "invalid-base-branch":
      return errorReply(400, error.kind, "baseBranch must be a branch name");
    case "repo-not-found":
      return errorReply(404, error.kind, "No such repository is visible to your GitHub login");
    case "already-watched":
      return errorReply(409, error.kind, "That repository is already watched");
    case "not-watched":
      return errorReply(404, error.kind, "That repository is not watched");
    case "github-unavailable":
      return errorReply(502, error.kind, error.message);
  }
}

function pullRequestErrorReply(error: PullRequestListError): ApiReply {
  return error.kind === "not-watched"
    ? errorReply(404, error.kind, "That repository is not watched")
    : errorReply(502, error.kind, error.message);
}

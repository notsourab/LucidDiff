import { isCommit, positiveInteger } from "../domain/explanation.js";
import { isRepositoryId } from "../domain/watched-repo.js";
import {
  parseBuilderSettings,
  type FileBuilderSettingsRepository,
} from "../repositories/builder-settings.repository.js";
import { BuildRequestError, type BuildsService } from "../services/builds.service.js";
import { ApiError, type ApiHandler, type ApiRequest, type Router } from "./router.js";

const PR = "/api/watched-repos/:owner/:name/pull-requests/:number";

export function registerBuildRoutes(
  router: Router,
  builds: BuildsService,
  settings: FileBuilderSettingsRepository,
): void {
  router
    .on("GET", "/api/settings/builder", async () => {
      try {
        return { status: 200, body: await settings.load() };
      } catch (error) {
        throw new ApiError(500, "builder-settings-unreadable", message(error));
      }
    })
    .on("PUT", "/api/settings/builder", async (request) => {
      const value = parseBuilderSettings(await request.json());
      if (!value) {
        throw new ApiError(400, "invalid-builder-settings", "Provide a command array, absolute clone paths by repo and a Challenge model.");
      }
      try {
        await settings.save(value);
      } catch (error) {
        throw new ApiError(500, "builder-settings-unwritable", message(error));
      }
      return { status: 200, body: value };
    })
    .on("GET", `${PR}/build-estimate`, buildRoute(async (repo, number, request) => ({
      status: 200,
      body: await builds.estimate(repo, number, request.query.get("full") === "true"),
    })))
    .on("POST", `${PR}/build`, buildRoute(async (repo, number, request) => {
      const supplied = await request.json();
      const headSha = supplied && typeof supplied === "object" && "headSha" in supplied ? supplied.headSha : null;
      if (!isCommit(headSha)) {
        throw new ApiError(400, "invalid-build-head", "Provide the headSha from a Build estimate.");
      }
      const full = supplied && typeof supplied === "object" && "fullRebuild" in supplied ? supplied.fullRebuild : false;
      if (typeof full !== "boolean") throw new ApiError(400, "invalid-full-rebuild", "fullRebuild must be a boolean.");
      const buildId = supplied && typeof supplied === "object" && "buildId" in supplied ? supplied.buildId : undefined;
      if (buildId !== undefined && (typeof buildId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(buildId))) {
        throw new ApiError(400, "invalid-build-id", "Expected a random UUID for the Build.");
      }
      const progress = await builds.start(repo, number, headSha, full, buildId);
      return { status: progress.state === "skipped" ? 200 : 202, body: progress };
    }))
    .on("GET", `${PR}/build/:id`, buildRoute(async (repo, number, request) => {
      const progress = builds.progress(repo, number, request.params.id ?? "");
      if (!progress) throw new ApiError(404, "build-not-found", "No such Build for this PR.");
      return { status: 200, body: progress };
    }));
}

function buildRoute(handle: (repo: string, number: number, request: ApiRequest) => ReturnType<ApiHandler>): ApiHandler {
  return async (request) => {
    const repo = `${request.params.owner}/${request.params.name}`;
    const supplied = request.params.number ?? "";
    const number = Number(supplied);
    if (!isRepositoryId(repo) || !/^\d+$/.test(supplied) || !positiveInteger(number)) {
      throw new ApiError(400, "invalid-pr", "Provide a repository and a positive PR number.");
    }
    try {
      return await handle(repo, number, request);
    } catch (error) {
      if (!(error instanceof BuildRequestError)) throw error;
      switch (error.code) {
        case "not-watched":
        case "pr-not-found":
          throw new ApiError(404, error.code, error.message);
        case "head-changed":
        case "build-in-progress":
        case "promotion-pr":
          throw new ApiError(409, error.code, error.message);
        case "github-unavailable":
          throw new ApiError(502, error.code, error.message);
        default:
          throw new ApiError(500, error.code, error.message);
      }
    }
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "LucidDiff could not access its builder settings.";
}

import type { CodebaseMapResponse } from "../../shared/codebase-map.js";
import type { Result } from "../lib/result.js";
import type { CodebaseMaps, MapServiceError } from "../services/codebase-maps.service.js";
import { errorReply, type ApiReply, type Router } from "./router.js";

export function registerMapRoutes(router: Router, maps: CodebaseMaps): Router {
  const path = "/api/watched-repos/:owner/:name/map";
  return router
    .on("GET", path, async ({ params }) => reply(await maps.current(`${params.owner}/${params.name}`)))
    .on("POST", path, async ({ params }) => reply(await maps.build(`${params.owner}/${params.name}`)));
}

function reply(result: Result<CodebaseMapResponse, MapServiceError>): ApiReply {
  if (result.ok) return { status: 200, body: result.value };
  const error = result.error;
  switch (error.kind) {
    case "not-watched":
    case "repo-not-found":
      return errorReply(404, error.kind, "That repository is not watched.");
    case "map-build-unavailable":
    case "already-watched":
      return errorReply(409, error.kind, "message" in error ? error.message : "That repository is already watched.");
    case "map-check-failed":
      return errorReply(422, error.kind, error.message);
    case "github-unavailable":
    case "map-build-failed":
      return errorReply(502, error.kind, error.message);
    case "map-storage-failed":
      return errorReply(500, error.kind, error.message);
    case "settings-unreadable":
    case "settings-unwritable":
      return errorReply(500, error.kind, error.reason);
  }
}

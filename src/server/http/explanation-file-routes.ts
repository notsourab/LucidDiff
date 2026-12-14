import { parseCodeReference, parseExplanation, positiveInteger } from "../domain/explanation.js";
import type { ExplanationsService } from "../services/explanations.service.js";
import type { OpenedExplanationsService } from "../services/opened-explanations.service.js";
import { serviceErrorReply } from "./api.js";
import { serializeExplanationFile } from "./explanation-file-serialization.js";
import { errorReply, type Router } from "./router.js";

export function registerExplanationFileRoutes(
  routes: Router, explanations: ExplanationsService, opened: OpenedExplanationsService,
): void {
  routes
    .on("GET", "/api/watched-repos/:owner/:name/pull-requests/:number/explanation/file", async (request) => {
      const number = Number(request.params.number);
      if (!positiveInteger(number)) return errorReply(400, "invalid-pr", "PR number must be a positive integer");
      const result = await explanations.file(`${request.params.owner}/${request.params.name}`, number);
      if (!result.ok) return serviceErrorReply(result.error);
      const filename = `${result.value.repository.replace("/", "-")}-pr-${number}.json`;
      return {
        status: 200,
        headers: { "content-disposition": `attachment; filename="${filename}"` },
        body: serializeExplanationFile(result.value),
      };
    })
    .on("POST", "/api/explanations/open", async (request) => {
      // An exported file includes the complete Revision history and can exceed a typical command body.
      const explanation = parseExplanation(await request.json(32 * 1024 * 1024));
      if (!explanation) return errorReply(400, "invalid-explanation", "Expected an agentWatch Explanation file");
      return { status: 200, body: await opened.open(explanation) };
    })
    .on("GET", "/api/explanations/open/:id", async (request) => {
      const view = opened.get(request.params.id ?? "");
      return view ? { status: 200, body: view } : serviceErrorReply({ kind: "explanation-not-found" });
    })
    .on("GET", "/api/explanations/open/:id/code", async (request) => {
      const reference = parseCodeReference({
        file: request.query.get("file"),
        commit: request.query.get("commit"),
        startLine: Number(request.query.get("startLine")),
        endLine: Number(request.query.get("endLine")),
      });
      if (!reference) return errorReply(400, "invalid-code-reference", "A file, commit and inclusive line range are required");
      const result = await opened.code(request.params.id ?? "", reference);
      return result.ok ? { status: 200, body: { text: result.value } } : serviceErrorReply(result.error);
    });
}

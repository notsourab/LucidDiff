import type { IncomingMessage } from "node:http";
import { errorReply, type ApiReply } from "./router.js";

const BODY_METHODS = new Set(["POST", "PUT", "PATCH"]);

/**
 * The API reads GitHub with the Teammate's login, so only agentWatch's own page may call it.
 * Checking Host defeats DNS rebinding; checking Origin and requiring a JSON body means
 * a page on another site can neither send a change directly nor as a simple form post.
 * Returns the refusal to send, or null to let the request through.
 */
export function refuseForeignRequest(request: IncomingMessage, port: number): ApiReply | null {
  const ownHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!ownHosts.includes(request.headers.host ?? "")) {
    return errorReply(403, "foreign-host", "agentWatch only answers requests to its own address");
  }
  const origin = request.headers.origin;
  if (origin !== undefined && !ownHosts.some((host) => origin === `http://${host}`)) {
    return errorReply(403, "foreign-origin", "agentWatch only answers its own page");
  }
  const contentType = request.headers["content-type"] ?? "";
  if (BODY_METHODS.has(request.method ?? "") && !/^application\/json\b/i.test(contentType)) {
    return errorReply(415, "json-required", "Send changes as application/json");
  }
  return null;
}

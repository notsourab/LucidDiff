import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Logger } from "pino";
import { refuseForeignRequest } from "./local-only.js";
import { ApiError, errorReply, type ApiReply, type Router } from "./router.js";
import { serveClient } from "./static-files.js";

const MAX_BODY_BYTES = 1_000_000;

export interface HttpServerOptions {
  routes: Router;
  clientDir: string;
  log: Logger;
  /** The port being listened on, known only once listening. */
  port: () => number;
}

/** Answers /api/* from the routes and everything else from the built browser app. */
export function createHttpServer({ routes, clientDir, log, port }: HttpServerOptions): Server {
  return createServer((request, response) => {
    const requestId = randomUUID();
    const requestLog = log.child({ requestId });
    response.setHeader("x-request-id", requestId);
    const url = new URL(request.url ?? "/", "http://localhost");
    const method = request.method ?? "GET";
    response.on("finish", () =>
      requestLog.info({ method, path: url.pathname, status: response.statusCode }, "request"),
    );
    handle(request, response, url, method).catch((error: unknown) => {
      requestLog.error({ err: error }, "request failed");
      if (!response.headersSent) send(response, errorReply(500, "internal", "Something went wrong in agentWatch"));
      else response.destroy();
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse, url: URL, method: string): Promise<void> {
    const refusal = refuseForeignRequest(request, port());
    if (refusal) return send(response, refusal);

    if (!url.pathname.startsWith("/api/")) {
      if (method !== "GET" && method !== "HEAD") return send(response, errorReply(405, "method-not-allowed", "Only GET"));
      return serveClient(clientDir, url.pathname, response);
    }

    const match = routes.match(method, url.pathname);
    if (match.kind === "not-found") return send(response, errorReply(404, "not-found", "No such API route"));
    if (match.kind === "method-not-allowed") {
      return send(response, errorReply(405, "method-not-allowed", "Method not allowed"));
    }
    try {
      send(response, await match.handler({
        params: match.params, query: url.searchParams, json: (maxBytes) => readJson(request, maxBytes),
      }));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      send(response, errorReply(error.status, error.code, error.message));
    }
  }
}

function send(response: ServerResponse, reply: ApiReply): void {
  if (reply.body === undefined) {
    response.writeHead(reply.status, reply.headers).end();
    return;
  }
  response.writeHead(reply.status, { "content-type": "application/json; charset=utf-8", ...reply.headers });
  response.end(JSON.stringify(reply.body));
}

async function readJson(request: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    // SAFETY: an IncomingMessage without setEncoding yields Buffers.
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > maxBytes) throw new ApiError(413, "body-too-large", "Request body is too large");
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (text === "") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid-json", "Request body must be JSON");
  }
}

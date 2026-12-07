import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { pino, type Level, type Logger } from "pino";
import type { GitHubGateway } from "./gateways/github.gateway.js";
import { apiRoutes } from "./http/api.js";
import { ApiError, errorReply, type ApiReply } from "./http/router.js";
import { serveClient } from "./http/static-files.js";
import { FileSettingsRepository } from "./repositories/settings.repository.js";
import { PullRequestsService } from "./services/pull-requests.service.js";
import { WatchedReposService } from "./services/watched-repos.service.js";

export interface ServerOptions {
  github: GitHubGateway;
  /** Where settings (and later, Explanation files) are kept. */
  dataDir: string;
  /** 0 picks a free port. */
  port: number;
  /** The built browser app. */
  clientDir: string;
  logLevel?: Level | "silent";
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

const HOST = "127.0.0.1";
const MAX_BODY_BYTES = 1_000_000;

/** Composition root: wires adapters into services and serves the API and browser app on localhost. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = pino({ level: options.logLevel ?? "info" }, pino.destination(2));
  const watchedRepos = new WatchedReposService(new FileSettingsRepository(options.dataDir), options.github);
  const routes = apiRoutes({ watchedRepos, pullRequests: new PullRequestsService(watchedRepos, options.github) });

  const server = createServer((request, response) => {
    const requestId = randomUUID();
    const requestLog = log.child({ requestId });
    response.setHeader("x-request-id", requestId);
    handle(request, response, requestLog).catch((error: unknown) => {
      requestLog.error({ err: error }, "request failed");
      if (!response.headersSent) send(response, errorReply(500, "internal", "Something went wrong in agentWatch"));
      else response.destroy();
    });
  });

  let port = 0;

  async function handle(request: IncomingMessage, response: ServerResponse, requestLog: Logger): Promise<void> {
    const url = new URL(request.url ?? "/", "http://localhost");
    const method = request.method ?? "GET";
    const refusal = refuseForeign(request, port);
    if (refusal) {
      requestLog.warn({ method, path: url.pathname, status: refusal.status }, "refused request");
      return send(response, refusal);
    }
    if (!url.pathname.startsWith("/api/")) {
      if (method !== "GET" && method !== "HEAD") return send(response, errorReply(405, "method-not-allowed", "Only GET"));
      return serveClient(options.clientDir, url.pathname, response);
    }

    const match = routes.match(method, url.pathname);
    if (match.kind === "not-found") return send(response, errorReply(404, "not-found", "No such API route"));
    if (match.kind === "method-not-allowed") {
      return send(response, errorReply(405, "method-not-allowed", "Method not allowed"));
    }
    try {
      const reply = await match.handler({
        params: match.params,
        query: url.searchParams,
        json: () => readJson(request),
        log: requestLog,
      });
      requestLog.info({ method, path: url.pathname, status: reply.status }, "request");
      send(response, reply);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      send(response, errorReply(error.status, error.code, error.message));
    }
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, HOST, () => {
      server.off("error", reject);
      resolve();
    });
  });
  // SAFETY: a TCP server listening on a host and port always has an AddressInfo address.
  port = (server.address() as AddressInfo).port;
  return {
    url: `http://${HOST}:${port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

const BODY_METHODS = new Set(["POST", "PUT", "PATCH"]);

/**
 * The API reads GitHub with the Teammate's login, so only agentWatch's own page may call it.
 * Checking Host defeats DNS rebinding; checking Origin and requiring a JSON body means
 * a page on another site can neither send a change directly nor as a simple form post.
 */
function refuseForeign(request: IncomingMessage, port: number): ApiReply | null {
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

function send(response: ServerResponse, reply: ApiReply): void {
  if (reply.body === undefined) {
    response.writeHead(reply.status).end();
    return;
  }
  response.writeHead(reply.status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(reply.body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    // SAFETY: an IncomingMessage without setEncoding yields Buffers.
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new ApiError(413, "body-too-large", "Request body is too large");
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

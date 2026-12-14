import { mkdtemp, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer, type RunningServer } from "../../src/server/app.js";
import type { BuilderGateway } from "../../src/server/gateways/builder.gateway.js";
import type { MapGitHubGateway } from "../../src/server/gateways/map-github.gateway.js";
import type { GitHubGateway } from "../../src/server/gateways/github.gateway.js";
import type { PullRequestContextGateway } from "../../src/server/gateways/pull-request-context.gateway.js";
import { err, ok } from "../../src/server/lib/result.js";
import { FakeGitHub } from "./fake-github.js";

export interface ApiResponse {
  status: number;
  // SAFETY-free escape hatch for assertions: tests inspect arbitrary JSON.
  body: any;
}

export interface TestAgentWatch {
  url: string;
  dataDir: string;
  get(path: string): Promise<ApiResponse>;
  post(path: string, body: unknown): Promise<ApiResponse>;
  put(path: string, body: unknown): Promise<ApiResponse>;
  patch(path: string, body: unknown): Promise<ApiResponse>;
  delete(path: string): Promise<ApiResponse>;
  /** Sends exactly these headers, as a browser on another site might (fetch can't set Host). */
  raw(method: string, path: string, headers: Record<string, string>, body?: string): Promise<{ status: number; text: string }>;
  /** Stops this process and starts a new one on the same data directory. */
  restart(): Promise<TestAgentWatch>;
  close(): Promise<void>;
}

const running: TestAgentWatch[] = [];
const dataDirs: string[] = [];
const emptyContext: PullRequestContextGateway = {
  async listPromotions() { return ok([]); },
  async listCarriedPullRequests() { return ok([]); },
  async listReviewThreads() { return err({ kind: "not-found" }); },
};

/** Starts agentWatch on a free port against a fake GitHub and a fresh data directory. */
export async function startAgentWatch(
  options: {
    github?: GitHubGateway;
    mapGitHub?: MapGitHubGateway;
    pullRequestContext?: PullRequestContextGateway;
    builder?: BuilderGateway;
    dataDir?: string;
    clientDir?: string;
  } = {},
): Promise<TestAgentWatch> {
  const dataDir = options.dataDir ?? (await freshDataDir());
  const github = options.github ?? new FakeGitHub();
  const server = await startServer({
    github,
    pullRequestContext: options.pullRequestContext ?? emptyContext,
    ...(options.mapGitHub ? { mapGitHub: options.mapGitHub } : {}),
    ...(options.builder ? { builder: options.builder } : {}),
    dataDir,
    port: 0,
    clientDir: options.clientDir ?? join(import.meta.dirname, "..", "fixtures", "client"),
    logLevel: "silent",
  });
  const instance = wrap(server, dataDir, () =>
    startAgentWatch({ ...options, github, dataDir }),
  );
  running.push(instance);
  return instance;
}

/** Closes every instance and removes data directories; call from afterEach. */
export async function stopAll(): Promise<void> {
  await Promise.all(running.splice(0).map((i) => i.close()));
  await Promise.all(dataDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
}

async function freshDataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "agentwatch-test-"));
  dataDirs.push(dir);
  return dir;
}

function wrap(
  server: RunningServer,
  dataDir: string,
  restartWith: () => Promise<TestAgentWatch>,
): TestAgentWatch {
  const call = async (method: string, path: string, body?: unknown): Promise<ApiResponse> => {
    const response = await fetch(server.url + path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await server.close();
  };
  return {
    url: server.url,
    dataDir,
    get: (path) => call("GET", path),
    post: (path, body) => call("POST", path, body),
    put: (path, body) => call("PUT", path, body),
    patch: (path, body) => call("PATCH", path, body),
    delete: (path) => call("DELETE", path),
    raw: (method, path, headers, body) => raw(server.url, method, path, headers, body),
    restart: async () => {
      await close();
      return restartWith();
    },
    close,
  };
}

function raw(
  baseUrl: string,
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: string,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(new URL(path, baseUrl), { method, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (text += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

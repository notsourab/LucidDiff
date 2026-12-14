import type { AddressInfo } from "node:net";
import { pino, type Level } from "pino";
import type { GitHubGateway } from "./gateways/github.gateway.js";
import { apiRoutes } from "./http/api.js";
import { createHttpServer } from "./http/server.js";
import { FileExplanationRepository } from "./repositories/explanation.repository.js";
import { ExplanationsService } from "./services/explanations.service.js";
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

/** Composition root: wires adapters into services and serves the API and browser app on localhost only. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = pino({ level: options.logLevel ?? "info" }, pino.destination(2));
  const watchedRepos = new WatchedReposService(new FileSettingsRepository(options.dataDir), options.github);
  const pullRequests = new PullRequestsService(watchedRepos, options.github);

  const explanations = new ExplanationsService(watchedRepos, options.github, new FileExplanationRepository(options.dataDir));

  let port = 0;
  const server = createHttpServer({
    routes: apiRoutes({ watchedRepos, pullRequests, explanations }),
    clientDir: options.clientDir,
    log,
    port: () => port,
  });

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

import type { AddressInfo } from "node:net";
import { pino, type Level } from "pino";
import { CommandBuilderGateway, type BuilderGateway } from "./gateways/builder.gateway.js";
import type { GitHubGateway } from "./gateways/github.gateway.js";
import { apiRoutes } from "./http/api.js";
import { registerBuildRoutes } from "./http/build-routes.js";
import { createHttpServer } from "./http/server.js";
import { FileBuilderSettingsRepository } from "./repositories/builder-settings.repository.js";
import { FileExplanationRepository } from "./repositories/explanation.repository.js";
import { FileSettingsRepository } from "./repositories/settings.repository.js";
import { BuildsService } from "./services/builds.service.js";
import { CheckService } from "./services/check.service.js";
import { ExplanationsService } from "./services/explanations.service.js";
import { PullRequestsService } from "./services/pull-requests.service.js";
import { WatchedReposService } from "./services/watched-repos.service.js";

export interface ServerOptions {
  github: GitHubGateway;
  builder?: BuilderGateway;
  /** Where settings and Explanation files are kept. */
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

  const explanationFiles = new FileExplanationRepository(options.dataDir);
  const explanations = new ExplanationsService(watchedRepos, options.github, explanationFiles);
  const builderSettings = new FileBuilderSettingsRepository(options.dataDir);
  const builder = options.builder ?? new CommandBuilderGateway();
  const builds = new BuildsService(watchedRepos, options.github, explanationFiles, new CheckService(options.github), builderSettings, builder);
  const routes = apiRoutes({ watchedRepos, pullRequests, explanations });
  registerBuildRoutes(routes, builds, builderSettings);

  let port = 0;
  const server = createHttpServer({
    routes,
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
    close: async () => {
      const waitingForBuilds = builds.close();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      await waitingForBuilds;
    },
  };
}

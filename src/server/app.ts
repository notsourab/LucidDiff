import { CheckCache } from "./repositories/check-cache.js";
import type { AddressInfo } from "node:net";
import { pino, type Level } from "pino";
import { CommandBuilderGateway, type BuilderGateway } from "./gateways/builder.gateway.js";
import type { GitHubGateway } from "./gateways/github.gateway.js";
import { mapBuildSession } from "./gateways/map-builder.gateway.js";
import { GhCliMapGateway, type MapGitHubGateway } from "./gateways/map-github.gateway.js";
import { GhCliPullRequestContextGateway, type PullRequestContextGateway } from "./gateways/pull-request-context.gateway.js";
import { apiRoutes } from "./http/api.js";
import { registerBuildRoutes } from "./http/build-routes.js";
import { registerExplanationFileRoutes } from "./http/explanation-file-routes.js";
import { registerMapRoutes } from "./http/map-api.js";
import { createHttpServer } from "./http/server.js";
import { FileBuilderSettingsRepository } from "./repositories/builder-settings.repository.js";
import { FileCodebaseMapRepository } from "./repositories/codebase-map.repository.js";
import { FileExplanationRepository } from "./repositories/explanation.repository.js";
import { FileSettingsRepository } from "./repositories/settings.repository.js";
import { BuildsService } from "./services/builds.service.js";
import { CheckService } from "./services/check.service.js";
import { changesForMergedRevision } from "./services/map-merges.service.js";
import { CodebaseMaps } from "./services/codebase-maps.service.js";
import { ExplanationsService } from "./services/explanations.service.js";
import { OpenedExplanationsService } from "./services/opened-explanations.service.js";
import { PullRequestContext } from "./services/pull-request-context.service.js";
import { PullRequestsService } from "./services/pull-requests.service.js";
import { WatchedReposService } from "./services/watched-repos.service.js";

export interface ServerOptions {
  github: GitHubGateway;
  builder?: BuilderGateway;
  mapGitHub?: MapGitHubGateway;
  pullRequestContext?: PullRequestContextGateway;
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
  const explanationFiles = new FileExplanationRepository(options.dataDir);
  const context = new PullRequestContext(options.github, options.pullRequestContext ?? new GhCliPullRequestContextGateway());
  const pullRequests = new PullRequestsService(watchedRepos, options.github, explanationFiles, context);
  const builderSettings = new FileBuilderSettingsRepository(options.dataDir);
  const builder = options.builder ?? new CommandBuilderGateway();
  const maps = new CodebaseMaps(watchedRepos, options.mapGitHub ?? new GhCliMapGateway(),
    new FileCodebaseMapRepository(options.dataDir), mapBuildSession(builder, builderSettings),
    (map, merge) => changesForMergedRevision(explanationFiles, map, merge));
  const cache = new CheckCache(options.dataDir);
  const check = new CheckService(options.github, (repository, pr, revision) =>
    maps.checkComponentReferences(repository, pr.baseBranch, revision), cache);
  const explanations = new ExplanationsService(watchedRepos, options.github, explanationFiles, check, context, cache);
  const opened = new OpenedExplanationsService(options.github, explanations, explanationFiles);
  const builds = new BuildsService(watchedRepos, options.github, explanationFiles, check, builderSettings, builder,
    (repo, branch, commit) => maps.snapshot(repo, branch, commit), opened, context);
  const routes = apiRoutes({ watchedRepos, pullRequests, explanations });
  registerBuildRoutes(routes, builds, builderSettings);
  registerExplanationFileRoutes(routes, explanations, opened);
  registerMapRoutes(routes, maps);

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
      const waitingForBuilds = Promise.all([builds.close(), maps.close()]);
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      await waitingForBuilds;
    },
  };
}

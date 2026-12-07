import type { GitHubError } from "../domain/github.js";
import { isRepositoryId, sameRepository, type WatchedRepo } from "../domain/watched-repo.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { Settings, SettingsRepository } from "../repositories/settings.repository.js";

export type WatchedRepoError =
  | { kind: "invalid-repo" }
  | { kind: "invalid-base-branch" }
  | { kind: "repo-not-found" }
  | { kind: "already-watched" }
  | { kind: "not-watched" }
  | { kind: "github-unavailable"; message: string };

export interface WatchedReposView {
  current: WatchedRepo | null;
  watchedRepos: WatchedRepo[];
}

/** The Teammate's Watched repos, their Base branches, and which one they are looking at. */
export class WatchedReposService {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly settings: SettingsRepository,
    private readonly github: GitHubGateway,
  ) {}

  async list(): Promise<WatchedReposView> {
    const settings = await this.settings.load();
    const current = settings.watchedRepos.find((r) => settings.currentRepo !== null && sameRepository(r.id, settings.currentRepo));
    return { current: current ?? null, watchedRepos: settings.watchedRepos };
  }

  async find(id: string): Promise<WatchedRepo | undefined> {
    const settings = await this.settings.load();
    return settings.watchedRepos.find((r) => sameRepository(r.id, id));
  }

  async add(input: { repo: unknown; baseBranch?: unknown }): Promise<Result<WatchedRepo, WatchedRepoError>> {
    if (!isRepositoryId(input.repo)) return err({ kind: "invalid-repo" });
    if (input.baseBranch !== undefined && !isBranchName(input.baseBranch)) {
      return err({ kind: "invalid-base-branch" });
    }
    const repoId = input.repo;
    const baseBranch = input.baseBranch;
    const found = await this.github.getRepository(repoId);
    if (!found.ok) return err(fromGitHub(found.error));
    const repository = found.value;

    return this.update((settings) => {
      if (settings.watchedRepos.some((r) => sameRepository(r.id, repository.id))) {
        return err({ kind: "already-watched" });
      }
      const watched: WatchedRepo = {
        id: repository.id,
        url: repository.url,
        baseBranch: baseBranch ?? repository.defaultBranch,
      };
      settings.watchedRepos.push(watched);
      settings.currentRepo ??= watched.id;
      return ok(watched);
    });
  }

  /** Sets the branch this Watched repo's PRs merge into. */
  changeBaseBranch(repo: string, baseBranch: unknown): Promise<Result<WatchedRepo, WatchedRepoError>> {
    if (!isBranchName(baseBranch)) return Promise.resolve(err({ kind: "invalid-base-branch" }));
    return this.update((settings) => {
      const watched = settings.watchedRepos.find((r) => sameRepository(r.id, repo));
      if (!watched) return err({ kind: "not-watched" });
      watched.baseBranch = baseBranch;
      return ok(watched);
    });
  }

  /** Stops watching a repo. If it was current, the first remaining Watched repo becomes current. */
  remove(repo: string): Promise<Result<void, WatchedRepoError>> {
    return this.update((settings) => {
      const index = settings.watchedRepos.findIndex((r) => sameRepository(r.id, repo));
      if (index === -1) return err({ kind: "not-watched" });
      const [removed] = settings.watchedRepos.splice(index, 1);
      if (removed && settings.currentRepo !== null && sameRepository(settings.currentRepo, removed.id)) {
        settings.currentRepo = settings.watchedRepos[0]?.id ?? null;
      }
      return ok(undefined);
    });
  }

  /** Makes another Watched repo the one the Teammate is looking at. */
  select(repo: unknown): Promise<Result<WatchedRepo, WatchedRepoError>> {
    if (!isRepositoryId(repo)) return Promise.resolve(err({ kind: "invalid-repo" }));
    return this.update((settings) => {
      const watched = settings.watchedRepos.find((r) => sameRepository(r.id, repo));
      if (!watched) return err({ kind: "not-watched" });
      settings.currentRepo = watched.id;
      return ok(watched);
    });
  }

  /** Runs one read-modify-write of the settings at a time, saving only on success. */
  private update<T>(
    change: (settings: Settings) => Result<T, WatchedRepoError>,
  ): Promise<Result<T, WatchedRepoError>> {
    const run = this.queue.then(async () => {
      const settings = await this.settings.load();
      const result = change(settings);
      if (result.ok) await this.settings.save(settings);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

function isBranchName(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && value === value.trim();
}

function fromGitHub(error: GitHubError): WatchedRepoError {
  return error.kind === "not-found" ? { kind: "repo-not-found" } : { kind: "github-unavailable", message: error.message };
}

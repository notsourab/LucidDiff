import type { GitHubError } from "../domain/github.js";
import { findWatchedRepo, sameRepository, type WatchedRepo } from "../domain/watched-repo.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { Settings, SettingsError, SettingsRepository } from "../repositories/settings.repository.js";

export type WatchedRepoError =
  | { kind: "repo-not-found" }
  | { kind: "already-watched" }
  | { kind: "not-watched" }
  | { kind: "github-unavailable"; message: string }
  | SettingsError;

export interface WatchedReposView {
  current: WatchedRepo | null;
  watchedRepos: WatchedRepo[];
}

/** The Teammate's Watched repos, their Base branches, and which one they are looking at. */
export interface WatchedRepos {
  list(): Promise<Result<WatchedReposView, WatchedRepoError>>;
  find(id: string): Promise<Result<WatchedRepo, WatchedRepoError>>;
  /** Without a Base branch, the repo's default branch is used. The first repo added becomes current. */
  add(repo: string, baseBranch?: string): Promise<Result<WatchedRepo, WatchedRepoError>>;
  changeBaseBranch(repo: string, baseBranch: string): Promise<Result<WatchedRepo, WatchedRepoError>>;
  /** If the removed repo was current, the first remaining Watched repo becomes current. */
  remove(repo: string): Promise<Result<void, WatchedRepoError>>;
  select(repo: string): Promise<Result<WatchedRepo, WatchedRepoError>>;
}

export class WatchedReposService implements WatchedRepos {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly settings: SettingsRepository,
    private readonly github: GitHubGateway,
  ) {}

  async list(): Promise<Result<WatchedReposView, WatchedRepoError>> {
    const loaded = await this.settings.load();
    if (!loaded.ok) return loaded;
    const { watchedRepos, currentRepo } = loaded.value;
    const current = currentRepo === null ? undefined : findWatchedRepo(watchedRepos, currentRepo);
    return ok({ current: current ?? null, watchedRepos });
  }

  async find(id: string): Promise<Result<WatchedRepo, WatchedRepoError>> {
    const loaded = await this.settings.load();
    if (!loaded.ok) return loaded;
    return watched(loaded.value, id);
  }

  async add(repo: string, baseBranch?: string): Promise<Result<WatchedRepo, WatchedRepoError>> {
    const found = await this.github.getRepository(repo);
    if (!found.ok) return err(fromGitHub(found.error));
    const repository = found.value;

    return this.update((settings) => {
      if (findWatchedRepo(settings.watchedRepos, repository.id)) return err({ kind: "already-watched" });
      const added: WatchedRepo = {
        id: repository.id,
        url: repository.url,
        baseBranch: baseBranch ?? repository.defaultBranch,
      };
      settings.watchedRepos.push(added);
      settings.currentRepo ??= added.id;
      return ok(added);
    });
  }

  changeBaseBranch(repo: string, baseBranch: string): Promise<Result<WatchedRepo, WatchedRepoError>> {
    return this.update((settings) => {
      const found = watched(settings, repo);
      if (found.ok) found.value.baseBranch = baseBranch;
      return found;
    });
  }

  remove(repo: string): Promise<Result<void, WatchedRepoError>> {
    return this.update((settings) => {
      const found = watched(settings, repo);
      if (!found.ok) return found;
      settings.watchedRepos = settings.watchedRepos.filter((r) => r !== found.value);
      if (settings.currentRepo !== null && sameRepository(settings.currentRepo, found.value.id)) {
        settings.currentRepo = settings.watchedRepos[0]?.id ?? null;
      }
      return ok(undefined);
    });
  }

  select(repo: string): Promise<Result<WatchedRepo, WatchedRepoError>> {
    return this.update((settings) => {
      const found = watched(settings, repo);
      if (found.ok) settings.currentRepo = found.value.id;
      return found;
    });
  }

  /** Runs one read-modify-write of the settings at a time, saving only on success. */
  private update<T>(
    change: (settings: Settings) => Result<T, WatchedRepoError>,
  ): Promise<Result<T, WatchedRepoError>> {
    const run = this.queue.then(async (): Promise<Result<T, WatchedRepoError>> => {
      const loaded = await this.settings.load();
      if (!loaded.ok) return loaded;
      const result = change(loaded.value);
      if (!result.ok) return result;
      const saved = await this.settings.save(loaded.value);
      return saved.ok ? result : saved;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

function watched(settings: Settings, id: string): Result<WatchedRepo, WatchedRepoError> {
  const found = findWatchedRepo(settings.watchedRepos, id);
  return found ? ok(found) : err({ kind: "not-watched" });
}

function fromGitHub(error: GitHubError): WatchedRepoError {
  return error.kind === "not-found" ? { kind: "repo-not-found" } : { kind: "github-unavailable", message: error.message };
}

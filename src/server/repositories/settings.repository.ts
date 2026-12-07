import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { WatchedRepo } from "../domain/watched-repo.js";
import { hasErrorCode } from "../lib/errors.js";
import { err, ok, type Result } from "../lib/result.js";

export interface Settings {
  watchedRepos: WatchedRepo[];
  currentRepo: string | null;
}

export type SettingsError =
  | { kind: "settings-unreadable"; path: string; reason: string }
  | { kind: "settings-unwritable"; path: string; reason: string };

export interface SettingsRepository {
  load(): Promise<Result<Settings, SettingsError>>;
  save(settings: Settings): Promise<Result<void, SettingsError>>;
}

interface SettingsFileV1 extends Settings {
  version: 1;
}

/** Settings kept as JSON in the agentWatch data directory. */
export class FileSettingsRepository implements SettingsRepository {
  private readonly path: string;

  constructor(private readonly dataDir: string) {
    this.path = join(dataDir, "settings.json");
  }

  async load(): Promise<Result<Settings, SettingsError>> {
    let text: string;
    try {
      text = await readFile(this.path, "utf8");
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return ok({ watchedRepos: [], currentRepo: null });
      return this.unreadable(error instanceof Error ? error.message : String(error));
    }
    let file: unknown;
    try {
      file = JSON.parse(text);
    } catch {
      return this.unreadable("it is not valid JSON");
    }
    if (!isSettingsFileV1(file)) return this.unreadable("it is not an agentWatch settings file (version 1)");
    return ok({ watchedRepos: file.watchedRepos, currentRepo: file.currentRepo });
  }

  async save(settings: Settings): Promise<Result<void, SettingsError>> {
    const file: SettingsFileV1 = { version: 1, ...settings };
    const temporary = `${this.path}.${process.pid}.tmp`;
    try {
      await mkdir(this.dataDir, { recursive: true });
      await writeFile(temporary, JSON.stringify(file, null, 2) + "\n", "utf8");
      await rename(temporary, this.path);
      return ok(undefined);
    } catch (error) {
      return err({
        kind: "settings-unwritable",
        path: this.path,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private unreadable(reason: string): Result<never, SettingsError> {
    return err({ kind: "settings-unreadable", path: this.path, reason });
  }
}

function isSettingsFileV1(value: unknown): value is SettingsFileV1 {
  if (typeof value !== "object" || value === null) return false;
  const file: Partial<Record<keyof SettingsFileV1, unknown>> = value;
  return (
    file.version === 1 &&
    (file.currentRepo === null || typeof file.currentRepo === "string") &&
    Array.isArray(file.watchedRepos) &&
    file.watchedRepos.every(isWatchedRepo)
  );
}

function isWatchedRepo(value: unknown): value is WatchedRepo {
  if (typeof value !== "object" || value === null) return false;
  const repo: Partial<Record<keyof WatchedRepo, unknown>> = value;
  return typeof repo.id === "string" && typeof repo.url === "string" && typeof repo.baseBranch === "string";
}

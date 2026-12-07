import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { WatchedRepo } from "../domain/watched-repo.js";

export interface Settings {
  watchedRepos: WatchedRepo[];
  currentRepo: string | null;
}

export interface SettingsRepository {
  load(): Promise<Settings>;
  save(settings: Settings): Promise<void>;
}

interface SettingsFileV1 extends Settings {
  version: 1;
}

const EMPTY: Settings = { watchedRepos: [], currentRepo: null };

/** Settings kept as JSON in the agentWatch data directory. */
export class FileSettingsRepository implements SettingsRepository {
  private readonly path: string;

  constructor(private readonly dataDir: string) {
    this.path = join(dataDir, "settings.json");
  }

  async load(): Promise<Settings> {
    let text: string;
    try {
      text = await readFile(this.path, "utf8");
    } catch (error) {
      if (isMissingFile(error)) return structuredClone(EMPTY);
      throw error;
    }
    // SAFETY: agentWatch is the only writer of this file, always as SettingsFileV1.
    const file = JSON.parse(text) as SettingsFileV1;
    return { watchedRepos: file.watchedRepos, currentRepo: file.currentRepo };
  }

  async save(settings: Settings): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const file: SettingsFileV1 = { version: 1, ...settings };
    const temporary = `${this.path}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(file, null, 2) + "\n", "utf8");
    await rename(temporary, this.path);
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

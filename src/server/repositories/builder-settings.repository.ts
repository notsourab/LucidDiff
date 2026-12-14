import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { isRepositoryId } from "../domain/watched-repo.js";
import { hasErrorCode } from "../lib/errors.js";

export interface BuilderSettings {
  preset: "custom" | "claude-code" | "codex";
  command: string[];
  model: string | null;
  clonePaths: Record<string, string>;
  challengeModel: string;
}

const DEFAULT_CHALLENGE_MODEL = "sonnet";

export function parseBuilderSettings(value: unknown): BuilderSettings | undefined {
  if (!isRecord(value)) return undefined;
  const { command, clonePaths, preset = "custom", model = null } = value;
  if (preset !== "custom" && preset !== "claude-code" && preset !== "codex") return undefined;
  const { challengeModel = preset === "codex" ? "gpt-6-luna" : DEFAULT_CHALLENGE_MODEL } = value;
  if (!Array.isArray(command) || !command.every((arg) => typeof arg === "string" && !arg.includes("\0"))) {
    return undefined;
  }
  if (command.length > 0 && !command[0].trim()) return undefined;
  if (!isRecord(clonePaths)) return undefined;
  if (model !== null && (typeof model !== "string" || !model.trim() || model.includes("\0"))) return undefined;
  if (typeof challengeModel !== "string" || !challengeModel.trim() || challengeModel.includes("\0")) return undefined;
  const paths: [string, string][] = [];
  for (const [repo, path] of Object.entries(clonePaths)) {
    if (!isRepositoryId(repo) || typeof path !== "string" || !isAbsolute(path) || path.includes("\0")) return undefined;
    paths.push([repo.toLowerCase(), path]);
  }
  return { preset, command, model: model?.trim() ?? null, clonePaths: Object.fromEntries(paths), challengeModel: challengeModel.trim() };
}

export class FileBuilderSettingsRepository {
  private readonly path: string;

  constructor(private readonly dataDir: string) {
    this.path = join(dataDir, "builder-settings.json");
  }

  async load(): Promise<BuilderSettings> {
    try {
      const contents: unknown = JSON.parse(await readFile(this.path, "utf8"));
      const settings = isRecord(contents) && contents.version === 1 ? parseBuilderSettings(contents) : undefined;
      if (!settings) throw new Error("Unexpected settings format.");
      return settings;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) {
        return { preset: "custom", command: [], model: null, clonePaths: {}, challengeModel: DEFAULT_CHALLENGE_MODEL };
      }
      throw new Error("agentWatch could not read its builder settings.", { cause: error });
    }
  }

  async save(settings: BuilderSettings): Promise<void> {
    const temporary = `${this.path}.${randomUUID()}.tmp`;
    try {
      await mkdir(this.dataDir, { recursive: true });
      await writeFile(temporary, JSON.stringify({ version: 1, ...settings }, null, 2) + "\n", { mode: 0o600 });
      await rename(temporary, this.path);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw new Error("agentWatch could not save its builder settings.", { cause: error });
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ExplanationFile } from "../../shared/explanation.js";
import { parseExplanation, positiveInteger } from "../domain/explanation.js";
import { isRepositoryId } from "../domain/watched-repo.js";
import { hasErrorCode } from "../lib/errors.js";

export class FileExplanationRepository {
  private readonly pending = new Map<string, Promise<void>>();

  constructor(private readonly dataDir: string) {}

  async get(repository: string, pullRequest: number): Promise<ExplanationFile | null> {
    const path = this.path(repository, pullRequest);
    try {
      const file = parseExplanation(JSON.parse(await readFile(path, "utf8")));
      if (!file || file.repository.toLowerCase() !== repository.toLowerCase() || file.pullRequest !== pullRequest) {
        throw new Error("The file does not contain a valid Explanation for this PR");
      }
      return file;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return null;
      throw error;
    }
  }

  async save(explanation: ExplanationFile): Promise<void> {
    const { repository, pullRequest } = explanation;
    await this.serialize(repository, pullRequest, () => this.write(explanation, false));
  }

  /** An opened file may establish a history only if this PR does not already have one. */
  saveIfMissing(explanation: ExplanationFile): Promise<boolean> {
    const { repository, pullRequest } = explanation;
    return this.serialize(repository, pullRequest, () => this.write(explanation, true));
  }

  update<T>(
    repository: string, number: number,
    transform: (current: ExplanationFile | null) => { explanation?: ExplanationFile; result: T },
  ): Promise<T> {
    return this.serialize(repository, number, async () => {
      const { explanation, result } = transform(await this.get(repository, number));
      if (explanation) {
        if (explanation.repository.toLowerCase() !== repository.toLowerCase() || explanation.pullRequest !== number) {
          throw new Error("Cannot update a different PR's Explanation");
        }
        await this.write(explanation, false);
      }
      return result;
    });
  }

  private async serialize<T>(repository: string, number: number, action: () => Promise<T>): Promise<T> {
    const key = this.path(repository, number);
    const result = (this.pending.get(key) ?? Promise.resolve()).then(action);
    const done = result.then(() => undefined, () => undefined);
    this.pending.set(key, done);
    try {
      return await result;
    } finally {
      if (this.pending.get(key) === done) this.pending.delete(key);
    }
  }

  private async write(explanation: ExplanationFile, createOnly: boolean): Promise<boolean> {
    const file = parseExplanation(explanation);
    if (!file) throw new Error("Cannot save an invalid Explanation");
    const path = this.path(file.repository, file.pullRequest);
    const temporary = `${path}.${randomUUID()}.tmp`;
    await mkdir(dirname(path), { recursive: true });
    try {
      await writeFile(temporary, JSON.stringify(file, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
      if (createOnly) await link(temporary, path);
      else await rename(temporary, path);
      return true;
    } catch (error) {
      if (createOnly && hasErrorCode(error, "EEXIST")) return false;
      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  private path(repository: string, pullRequest: number): string {
    if (!isRepositoryId(repository) || !positiveInteger(pullRequest)) throw new Error("Invalid PR identity");
    return join(this.dataDir, "explanations", repository.toLowerCase(), `${pullRequest}.json`);
  }
}

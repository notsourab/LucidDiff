import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ExplanationFile } from "../../shared/explanation.js";
import { parseExplanation, positiveInteger } from "../domain/explanation.js";
import { isRepositoryId } from "../domain/watched-repo.js";
import { hasErrorCode } from "../lib/errors.js";

export class FileExplanationRepository {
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
    if (!parseExplanation(explanation)) throw new Error("Cannot save an invalid Explanation");
    const path = this.path(explanation.repository, explanation.pullRequest);
    const temporary = `${path}.${randomUUID()}.tmp`;
    await mkdir(dirname(path), { recursive: true });
    try {
      await writeFile(temporary, JSON.stringify(explanation, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
      await rename(temporary, path);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  private path(repository: string, pullRequest: number): string {
    if (!isRepositoryId(repository) || !positiveInteger(pullRequest)) throw new Error("Invalid PR identity");
    return join(this.dataDir, "explanations", repository.toLowerCase(), `${pullRequest}.json`);
  }
}

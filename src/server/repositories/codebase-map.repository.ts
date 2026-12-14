import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CodebaseMap } from "../../shared/codebase-map.js";
import { hasErrorCode } from "../lib/errors.js";

/** Checkpoints are retained so old Revisions can render against their original before-state. */
export class FileCodebaseMapRepository {
  constructor(private readonly dataDir: string) {}

  async get(repository: string, branch: string, commit?: string): Promise<CodebaseMap | null> {
    const directory = this.directory(repository, branch);
    try {
      const checkpoint = commit ?? (await readFile(join(directory, "current"), "utf8")).trim();
      if (!/^[a-f\d]{40}$/i.test(checkpoint)) throw new Error("Invalid Codebase map checkpoint.");
      // Files in this directory are only written by save, after the graph passes the Check.
      return JSON.parse(await readFile(join(directory, `${checkpoint}.json`), "utf8")) as CodebaseMap;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return null;
      throw error;
    }
  }

  async save(map: CodebaseMap): Promise<void> {
    if (!/^[a-f\d]{40}$/i.test(map.commit)) throw new Error("Invalid Codebase map commit.");
    const directory = this.directory(map.repository, map.baseBranch);
    await mkdir(directory, { recursive: true });
    await replaceFile(join(directory, `${map.commit}.json`), JSON.stringify(map));
    await replaceFile(join(directory, "current"), map.commit);
  }

  private directory(repository: string, branch: string): string {
    const key = createHash("sha256").update(JSON.stringify([repository.toLowerCase(), branch])).digest("hex");
    return join(this.dataDir, "maps", key);
  }
}

async function replaceFile(file: string, value: string): Promise<void> {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, value, { mode: 0o600, flag: "wx" });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

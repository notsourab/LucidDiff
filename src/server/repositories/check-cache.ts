import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Revision, RevisionCheck } from "../../shared/explanation.js";

export function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

interface Entry {
  inputs: string;
  head: string;
  history: string;
  check: RevisionCheck;
}

interface Preview {
  source: string;
  pullRequest: { headSha: string };
  checks: (RevisionCheck & { revision: number })[];
  unappliedSuggestions?: Revision["unappliedSuggestions"];
}

/** One replaceable entry per revision. Bump the directory version when check rules change. */
export class CheckCache {
  private readonly directory: string;

  constructor(dataDir: string) {
    this.directory = join(dataDir, "cache", "checks-v1");
  }

  async read(key: string, inputs: string): Promise<Entry | undefined> {
    try {
      const entry: Entry = JSON.parse(await readFile(join(this.directory, key), "utf8"));
      if (entry.inputs === inputs && entry.check.passed === true) return entry;
    } catch {
      // Missing or damaged cache entries are recomputed.
    }
  }

  async preview(key: string, source: string): Promise<Preview | null> {
    try {
      const saved: Preview = JSON.parse(await readFile(join(this.directory, key), "utf8"));
      if (saved.source === source && saved.checks.length && saved.checks.every(check => check.passed)) return saved;
    } catch {
      // Fall back to a live open.
    }
    return null;
  }

  async savePreview(key: string, preview: Preview | null): Promise<void> {
    if (!preview) {
      await rm(join(this.directory, key), { force: true }).catch(() => {});
      return;
    }
    const previous = await this.preview(key, preview.source);
    if (fingerprint(previous) !== fingerprint(preview)) await this.write(key, preview);
  }

  async write(key: string, entry: Entry | Preview): Promise<void> {
    const temporary = join(this.directory, randomUUID());
    try {
      await mkdir(this.directory, { recursive: true });
      await writeFile(temporary, JSON.stringify(entry), { mode: 0o600 });
      await rename(temporary, join(this.directory, key));
    } catch {
      // A read-only or full disk must not prevent reading a verified revision.
      await rm(temporary, { force: true }).catch(() => {});
    }
  }
}

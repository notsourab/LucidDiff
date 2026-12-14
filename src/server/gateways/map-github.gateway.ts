import type { MapMerge } from "../../shared/codebase-map.js";
import type { GitHubError } from "../domain/github.js";
import { err, ok, type Result } from "../lib/result.js";
import { runGh, type RunGh } from "./gh-cli.gateway.js";

export interface MapGitHubGateway {
  getBranchHead(repository: string, branch: string): Promise<Result<string, GitHubError>>;
  /** null means the map's commit is no longer an ancestor of the Base branch. */
  listMerges(repository: string, branch: string, from: string, to: string): Promise<Result<MapMerge[] | null, GitHubError>>;
}

interface ComparedCommits {
  status: "ahead" | "behind" | "diverged" | "identical";
  commits: { sha: string }[];
}

interface AssociatedPullRequest {
  number: number;
  title: string;
  html_url: string;
  head: { sha: string };
  base: { ref: string };
  merge_commit_sha: string | null;
  merged_at: string | null;
}

export class GhCliMapGateway implements MapGitHubGateway {
  constructor(private readonly gh: RunGh = runGh) {}

  async getBranchHead(repository: string, branch: string): Promise<Result<string, GitHubError>> {
    const result = await this.json<{ sha: string }>(`repos/${repository}/commits/${encodeURIComponent(branch)}`);
    return result.ok ? ok(result.value.sha) : result;
  }

  async listMerges(repository: string, branch: string, from: string, to: string): Promise<Result<MapMerge[] | null, GitHubError>> {
    if (from === to) return ok([]);
    const compared = await this.json<ComparedCommits[]>(`repos/${repository}/compare/${from}...${to}?per_page=100`, true);
    if (!compared.ok) return compared;
    const [firstPage] = compared.value;
    if (!firstPage || firstPage.status === "behind" || firstPage.status === "diverged") return ok(null);

    const commits = compared.value.flatMap(({ commits }) => commits);
    const merges = new Map<number, MapMerge>();
    // Cap concurrent gh subprocesses while allowing long-lived maps to catch up in order.
    for (let offset = 0; offset < commits.length; offset += 8) {
      const batch = commits.slice(offset, offset + 8);
      const results = await Promise.all(batch.map(({ sha }) =>
        this.json<AssociatedPullRequest[][]>(`repos/${repository}/commits/${sha}/pulls?per_page=100`, true)));
      for (const [index, result] of results.entries()) {
        if (!result.ok) return result;
        for (const pr of result.value.flat()) {
          if (pr.merged_at && pr.base.ref === branch && pr.merge_commit_sha === batch[index]?.sha) {
            merges.set(pr.number, { number: pr.number, title: pr.title, url: pr.html_url,
              headSha: pr.head.sha, commit: pr.merge_commit_sha, mergedAt: pr.merged_at });
          }
        }
      }
    }
    return ok([...merges.values()]);
  }

  private async json<T>(endpoint: string, paginated = false): Promise<Result<T, GitHubError>> {
    const result = await this.gh(["api", ...(paginated ? ["--paginate", "--slurp"] : []), endpoint]);
    if (result.kind === "not-installed") return err({ kind: "unavailable", message: "Install the GitHub CLI (gh) and run gh auth login." });
    if (result.exitCode !== 0) return err({ kind: "unavailable", message: result.stderr.trim() || "Could not read the Base branch from GitHub." });
    try {
      // SAFETY: these responses are the recorded shapes of the GitHub REST endpoints above.
      return ok(JSON.parse(result.stdout) as T);
    } catch {
      return err({ kind: "unavailable", message: "GitHub returned unreadable Base branch metadata." });
    }
  }
}

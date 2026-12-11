import { execFile } from "node:child_process";
import type { GitHubError, GitHubRepository, PullRequest, PullRequestState } from "../domain/github.js";
import { hasErrorCode } from "../lib/errors.js";
import { err, ok, type Result } from "../lib/result.js";
import type { GitHubGateway, PullRequestQuery } from "./github.gateway.js";

export type GhResult =
  | { kind: "exited"; exitCode: number; stdout: string; stderr: string }
  | { kind: "not-installed" };

/** Runs one `gh` command and reports how it ended. */
export type RunGh = (args: string[]) => Promise<GhResult>;

/** Runs the real `gh`, never prompting, under whatever login the Teammate already has. */
export const runGh: RunGh = (args) =>
  new Promise((resolve) => {
    execFile(
      "gh",
      args,
      {
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1" },
      },
      (error, stdout, stderr) => {
        if (hasErrorCode(error, "ENOENT")) return resolve({ kind: "not-installed" });
        const exitCode = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolve({ kind: "exited", exitCode, stdout, stderr });
      },
    );
  });

const PR_FIELDS = "number,title,url,author,state,isDraft,baseRefName,headRefOid,updatedAt,mergedAt";

interface GhRepository {
  nameWithOwner: string;
  url: string;
  defaultBranchRef: { name: string } | null;
}

interface GhPullRequest {
  number: number;
  title: string;
  url: string;
  author: { login: string } | null;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  baseRefName: string;
  headRefOid: string;
  updatedAt: string;
  mergedAt: string | null;
}

const STATES: Record<GhPullRequest["state"], PullRequestState> = {
  OPEN: "open",
  CLOSED: "closed",
  MERGED: "merged",
};

/** The GitHub gateway backed by the GitHub CLI, so agentWatch needs no token of its own. */
export class GhCliGateway implements GitHubGateway {
  constructor(private readonly gh: RunGh = runGh) {}

  async getRepository(id: string): Promise<Result<GitHubRepository, GitHubError>> {
    const result = await this.json<GhRepository>(["repo", "view", id, "--json", "nameWithOwner,url,defaultBranchRef"]);
    if (!result.ok) return result;
    const repo = result.value;
    return ok({ id: repo.nameWithOwner, url: repo.url, defaultBranch: repo.defaultBranchRef?.name ?? "main" });
  }

  async listPullRequests(
    repositoryId: string,
    query: PullRequestQuery,
  ): Promise<Result<PullRequest[], GitHubError>> {
    const result = await this.json<GhPullRequest[]>([
      "pr",
      "list",
      "--repo",
      repositoryId,
      "--state",
      query.state,
      "--base",
      query.baseBranch,
      "--search",
      query.drafts === "exclude" ? "draft:false sort:updated-desc" : "sort:updated-desc",
      "--limit",
      String(query.limit),
      "--json",
      PR_FIELDS,
    ]);
    if (!result.ok) return result;
    return ok(
      result.value.map((pr) => ({
        number: pr.number,
        title: pr.title,
        url: pr.url,
        author: pr.author?.login ?? "ghost",
        state: STATES[pr.state],
        isDraft: pr.isDraft,
        baseBranch: pr.baseRefName,
        headSha: pr.headRefOid,
        updatedAt: pr.updatedAt,
        mergedAt: pr.mergedAt,
      })),
    );
  }

  private async json<T>(args: string[]): Promise<Result<T, GitHubError>> {
    const result = await this.gh(args);
    if (result.kind === "not-installed") {
      return err({
        kind: "unavailable",
        message: "agentWatch reads GitHub through the GitHub CLI. Install the GitHub CLI (gh) and run `gh auth login`.",
      });
    }
    if (result.exitCode !== 0) {
      const message = result.stderr.trim() || `gh exited with code ${result.exitCode}`;
      if (/Could not resolve to a Repository/i.test(message)) return err({ kind: "not-found" });
      return err({ kind: "unavailable", message });
    }
    try {
      // SAFETY: gh prints exactly the --json fields requested, in GitHub's documented shapes.
      return ok(JSON.parse(result.stdout) as T);
    } catch {
      return err({ kind: "unavailable", message: "gh printed output agentWatch could not read" });
    }
  }
}

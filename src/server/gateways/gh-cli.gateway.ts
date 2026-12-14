import { execFile } from "node:child_process";
import type { IssueSnapshot } from "../../shared/explanation.js";
import type {
  GitHubError, GitHubRepository, PullRequest, PullRequestDetail, PullRequestFile, PullRequestState,
} from "../domain/github.js";
import { hasErrorCode } from "../lib/errors.js";
import { err, ok, type Result } from "../lib/result.js";
import type { CommitComparison, GitHubGateway, PullRequestQuery } from "./github.gateway.js";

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

interface RestPullRequest {
  number: number;
  title: string;
  html_url: string;
  user: { login: string } | null;
  state: "open" | "closed";
  draft: boolean;
  base: { ref: string; sha: string };
  head: { ref: string; sha: string; repo?: { full_name: string } | null };
  updated_at: string;
  merged_at: string | null;
  merge_commit_sha?: string | null;
  commits?: number;
  body: string | null;
}

interface RestChangedFile {
  filename: string;
  previous_filename?: string;
  status?: string;
  additions?: number;
  deletions?: number;
  patch?: string;
}

interface RestContents {
  type: string;
  encoding?: string;
  content?: string;
  submodule_git_url?: string;
}

interface RestComparison {
  status: string;
  total_commits: number;
  files?: RestChangedFile[];
  commits: { sha: string }[];
}

function changedFile(file: RestChangedFile): PullRequestFile {
  const { additions, deletions } = file;
  const stats = additions !== undefined && Number.isSafeInteger(additions) && additions >= 0
    && deletions !== undefined && Number.isSafeInteger(deletions) && deletions >= 0 ? { additions, deletions } : undefined;
  return {
    path: file.filename,
    ...(file.previous_filename === undefined ? {} : { previousPath: file.previous_filename }),
    ...(file.status === "added" || file.status === "removed" ? { status: file.status } : {}),
    ...(stats ? { stats } : {}),
    ...(file.patch === undefined ? {} : { patch: file.patch }),
  };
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

  async getIssue(
    repositoryId: string, number: number,
  ): Promise<Result<Extract<IssueSnapshot, { source: "issue" }>, GitHubError>> {
    const result = await this.json<{ title: string; body: string | null; html_url: string; pull_request?: object }>([
      "api", `repos/${repositoryId}/issues/${number}`,
    ]);
    if (!result.ok) return result;
    const issue = result.value;
    // GitHub's Issues endpoint also returns pull requests.
    if (issue.pull_request) return err({ kind: "not-found" });
    return ok({ source: "issue", title: issue.title, body: issue.body ?? "", url: issue.html_url });
  }

  async getPullRequest(repositoryId: string, pullRequest: number): Promise<Result<PullRequestDetail, GitHubError>> {
    const result = await this.json<RestPullRequest>(["api", `repos/${repositoryId}/pulls/${pullRequest}`]);
    if (!result.ok) return result;
    const pr = result.value;
    return ok({
      number: pr.number,
      title: pr.title,
      url: pr.html_url,
      author: pr.user?.login ?? "ghost",
      state: pr.merged_at ? "merged" : pr.state,
      isDraft: pr.draft,
      baseBranch: pr.base.ref,
      baseSha: pr.base.sha,
      headSha: pr.head.sha,
      headBranch: pr.head.ref,
      ...(pr.head.repo !== undefined ? { isCrossRepository: pr.head.repo === null
        || pr.head.repo.full_name.toLowerCase() !== repositoryId.toLowerCase() } : {}),
      updatedAt: pr.updated_at,
      mergedAt: pr.merged_at,
      description: pr.body ?? "",
    });
  }

  async getPullRequestCommits(repositoryId: string, pullRequest: number): Promise<Result<string[], GitHubError>> {
    const endpoint = `repos/${repositoryId}/pulls/${pullRequest}/commits?per_page=100`;
    const result = await this.json<{ sha: string }[][]>(["api", "--paginate", "--slurp", endpoint]);
    if (!result.ok) return result;
    const commits = result.value.flat().map(({ sha }) => sha);
    if (commits.length < 250) return ok(commits);
    return this.completeCommitList(repositoryId, pullRequest, commits);
  }

  private async completeCommitList(
    repositoryId: string, pullRequest: number, known: string[],
  ): Promise<Result<string[], GitHubError>> {
    const root = `repos/${repositoryId}`;
    const snapshot = await this.json<RestPullRequest>(["api", `${root}/pulls/${pullRequest}`]);
    if (!snapshot.ok) return snapshot;
    const pr = snapshot.value;
    if (pr.commits === known.length && known.at(-1) === pr.head.sha) return ok(known);

    const current = await this.comparisonCommits(root, pr.base.sha, pr.head.sha, known);
    if (current.ok && current.value) return ok(current.value);
    if (pr.merged_at && pr.merge_commit_sha) {
      // The current Base branch may already include the source commits of a merged PR.
      const merge = await this.json<{ parents: { sha: string }[] }>([
        "api", `${root}/commits/${pr.merge_commit_sha}`,
      ]);
      if (!merge.ok) return merge;
      const priorBase = merge.value.parents[0]?.sha;
      if (priorBase && priorBase !== pr.base.sha) {
        const original = await this.comparisonCommits(root, priorBase, pr.head.sha, known);
        if (!original.ok) return original;
        if (original.value) return ok(original.value);
      }
    }
    if (!current.ok) return current;
    return err({ kind: "unavailable", message: "GitHub did not provide a complete commit list for this PR" });
  }

  private async comparisonCommits(
    root: string, base: string, head: string, known: string[],
  ): Promise<Result<string[] | null, GitHubError>> {
    const compared = await this.json<RestComparison[]>([
      "api", "--paginate", "--slurp", `${root}/compare/${base}...${head}?per_page=100`,
    ]);
    if (!compared.ok) return compared;
    const commits = compared.value.flatMap((page) => page.commits.map(({ sha }) => sha));
    const unique = new Set(commits);
    return ok(unique.size === compared.value[0]?.total_commits && commits.at(-1) === head
      && known.every((commit) => unique.has(commit)) ? commits : null);
  }

  async getChangedFiles(
    repositoryId: string, pullRequest: PullRequestDetail, commit: string,
  ): Promise<Result<PullRequestFile[], GitHubError>> {
    if (commit === pullRequest.headSha) {
      const endpoint = `repos/${repositoryId}/pulls/${pullRequest.number}/files?per_page=100`;
      const result = await this.json<RestChangedFile[][]>(["api", "--paginate", "--slurp", endpoint]);
      if (!result.ok) return result;
      const current = await this.getPullRequest(repositoryId, pullRequest.number);
      if (!current.ok) return current;
      if (current.value.headSha === commit && current.value.baseSha === pullRequest.baseSha) {
        const files = result.value.flat();
        if (files.length >= 3000) {
          return err({ kind: "unavailable", message: "GitHub may have truncated the PR's changed file list" });
        }
        return ok(files.map(changedFile));
      }
    }

    const comparison = await this.json<{ files?: RestChangedFile[] }>([
      "api", `repos/${repositoryId}/compare/${pullRequest.baseSha}...${commit}?per_page=1`,
    ]);
    if (!comparison.ok) return comparison;
    const files = comparison.value.files;
    if (!files || files.length >= 300) {
      return err({ kind: "unavailable", message: "GitHub may have truncated the commit's changed file list" });
    }
    return ok(files.map(changedFile));
  }

  async compareCommits(repositoryId: string, before: string, after: string): Promise<Result<CommitComparison, GitHubError>> {
    const endpoint = `repos/${repositoryId}/compare/${before}...${after}?per_page=100`;
    const response = await this.json<RestComparison[]>(["api", "--paginate", "--slurp", endpoint]);
    if (!response.ok) return response;
    const first = response.value[0];
    if (first && first.status !== "ahead") return ok({ descendant: false, files: [], commits: [] });
    const commits = response.value.flatMap((page) => page.commits.map(({ sha }) => sha));
    const files = first?.files;
    if (!files || files.length >= 300 || commits.length !== first?.total_commits) {
      return err({ kind: "unavailable", message: "GitHub may have truncated the incremental change list" });
    }
    return ok({ descendant: true, files: files.map(changedFile), commits });
  }

  async getFileAtCommit(repositoryId: string, path: string, commit: string): Promise<Result<string, GitHubError>> {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const endpoint = `repos/${repositoryId}/contents/${encodedPath}?ref=${commit}`;
    const result = await this.json<RestContents>(["api", "-H", "Accept: application/vnd.github.object+json", endpoint]);
    if (!result.ok) return result;
    const file = result.value;
    if (file.type !== "file" || file.submodule_git_url) return err({ kind: "not-found" });
    if (file.encoding === "base64" && typeof file.content === "string") {
      return ok(Buffer.from(file.content, "base64").toString("utf8"));
    }
    return this.output(["api", "-H", "Accept: application/vnd.github.raw+json", endpoint]);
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
    const result = await this.output(args);
    if (!result.ok) return result;
    try {
      // SAFETY: gh prints the requested fields in GitHub's documented shapes.
      return ok(JSON.parse(result.value) as T);
    } catch {
      return err({ kind: "unavailable", message: "gh printed output agentWatch could not read" });
    }
  }

  private async output(args: string[]): Promise<Result<string, GitHubError>> {
    const result = await this.gh(args);
    if (result.kind === "not-installed") {
      return err({
        kind: "unavailable",
        message: "agentWatch reads GitHub through the GitHub CLI. Install the GitHub CLI (gh) and run `gh auth login`.",
      });
    }
    if (result.exitCode !== 0) {
      const message = result.stderr.trim() || `gh exited with code ${result.exitCode}`;
      if (/Could not resolve to a Repository|HTTP 404/i.test(message)) return err({ kind: "not-found" });
      return err({ kind: "unavailable", message });
    }
    return ok(result.stdout);
  }
}

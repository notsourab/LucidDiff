import recording from "../fixtures/github/recorded-prs.json" with { type: "json" };
import type { GitHubError, GitHubRepository, PullRequest, PullRequestDetail, PullRequestFile } from "../../src/server/domain/github.js";
import type { CommitComparison, GitHubGateway, PullRequestQuery } from "../../src/server/gateways/github.gateway.js";
import { err, ok, type Result } from "../../src/server/lib/result.js";

export interface RecordedRepository extends GitHubRepository {
  pullRequests: PullRequest[];
  details?: Record<string, {
    description: string; baseSha: string; headBranch: string;
    commits: string[];
    changedFiles: Record<string, PullRequestFile[]>;
    files: Record<string, Record<string, string>>;
  }>;
}

/**
 * Stands in for GitHub, serving the synthetic PRs in test/fixtures/github and
 * answering PR queries the way GhCliGateway's gh search does.
 */
export class FakeGitHub implements GitHubGateway {
  private outage: string | null = null;
  private readonly repositories: RecordedRepository[];

  constructor(repositories: RecordedRepository[] = FakeGitHub.recorded()) {
    this.repositories = repositories;
  }

  static recorded(): RecordedRepository[] {
    // SAFETY: the fixture is written in the gateway's own PullRequest shape (plus createdAt,
    // kept so the recording lists PRs newest-created first, as gh does).
    return structuredClone(recording.repositories) as RecordedRepository[];
  }

  /** Every later call fails as if GitHub (or the gh login) were unreachable. */
  goOffline(message = "gh: not logged in to github.com"): void {
    this.outage = message;
  }

  async getRepository(id: string): Promise<Result<GitHubRepository, GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    const repository = this.find(id);
    if (!repository) return err({ kind: "not-found" });
    const { pullRequests: _, details: _details, ...rest } = repository;
    return ok(rest);
  }

  async getPullRequest(repositoryId: string, pullRequest: number): Promise<Result<PullRequestDetail, GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    const repository = this.find(repositoryId);
    const pr = repository?.pullRequests.find(({ number }) => number === pullRequest);
    if (!pr) return err({ kind: "not-found" });
    const detail = repository?.details?.[pullRequest];
    return ok({
      ...pr,
      description: detail?.description ?? "",
      baseSha: detail?.baseSha ?? "b".repeat(40),
      headBranch: detail?.headBranch ?? `feature-${pullRequest}`,
    });
  }

  async getPullRequestCommits(repositoryId: string, pullRequest: number): Promise<Result<string[], GitHubError>> {
    const pr = await this.getPullRequest(repositoryId, pullRequest);
    if (!pr.ok) return pr;
    return ok(this.find(repositoryId)?.details?.[pullRequest]?.commits ?? [pr.value.headSha]);
  }

  async getChangedFiles(
    repositoryId: string, pullRequest: PullRequestDetail, commit: string,
  ): Promise<Result<PullRequestFile[], GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    const files = this.find(repositoryId)?.details?.[pullRequest.number]?.changedFiles[commit];
    return files ? ok(files) : err({ kind: "not-found" });
  }

  async compareCommits(_repositoryId: string, _before: string, _after: string): Promise<Result<CommitComparison, GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    return ok({ descendant: false, files: [], commits: [] });
  }

  async getFileAtCommit(repositoryId: string, path: string, commit: string): Promise<Result<string, GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    for (const detail of Object.values(this.find(repositoryId)?.details ?? {})) {
      const file = detail.files[commit]?.[path];
      if (file !== undefined) return ok(file);
    }
    return err({ kind: "not-found" });
  }

  async listPullRequests(
    repositoryId: string,
    query: PullRequestQuery,
  ): Promise<Result<PullRequest[], GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    const repository = this.find(repositoryId);
    if (!repository) return err({ kind: "not-found" });
    return ok(
      repository.pullRequests
        .filter((pr) => pr.state === query.state && pr.baseBranch === query.baseBranch)
        .filter((pr) => query.drafts === "include" || !pr.isDraft)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, query.limit),
    );
  }

  private find(id: string): RecordedRepository | undefined {
    return this.repositories.find((r) => r.id.toLowerCase() === id.toLowerCase());
  }
}

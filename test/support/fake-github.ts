import recording from "../fixtures/github/recorded-prs.json" with { type: "json" };
import type { GitHubError, PullRequest, Repository } from "../../src/server/domain/github.js";
import type { GitHubGateway, PullRequestQuery } from "../../src/server/gateways/github.gateway.js";
import { err, ok, type Result } from "../../src/server/lib/result.js";

interface RecordedRepository extends Repository {
  pullRequests: PullRequest[];
}

/** Stands in for GitHub, serving the PRs recorded in test/fixtures/github. */
export class FakeGitHub implements GitHubGateway {
  private outage: string | null = null;
  private readonly repositories: RecordedRepository[];

  constructor(repositories: RecordedRepository[] = FakeGitHub.recorded()) {
    this.repositories = repositories;
  }

  static recorded(): RecordedRepository[] {
    // SAFETY: the fixture is written in the gateway's own PullRequest shape.
    return structuredClone(recording.repositories) as RecordedRepository[];
  }

  /** Every later call fails as if GitHub (or the gh login) were unreachable. */
  goOffline(message = "gh: not logged in to github.com"): void {
    this.outage = message;
  }

  async getRepository(id: string): Promise<Result<Repository, GitHubError>> {
    if (this.outage) return err({ kind: "unavailable", message: this.outage });
    const repository = this.find(id);
    if (!repository) return err({ kind: "not-found" });
    const { pullRequests: _, ...rest } = repository;
    return ok(rest);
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
        .slice(0, query.limit),
    );
  }

  private find(id: string): RecordedRepository | undefined {
    return this.repositories.find((r) => r.id.toLowerCase() === id.toLowerCase());
  }
}

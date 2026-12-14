import type { GitHubError, PullRequest, PullRequestState } from "../domain/github.js";
import { err, ok, type Result } from "../lib/result.js";
import { runGh, type RunGh } from "./gh-cli.gateway.js";

export interface PromotionFeature {
  number: number;
  title: string;
  url: string;
}

export interface PromotionQuery {
  state: "open" | "merged";
  fromBranch: string;
  limit: number;
}

export interface ReviewComment {
  body: string;
  url: string;
}

export interface ReviewThread {
  isResolved: boolean;
  isOutdated: boolean;
  comments: ReviewComment[];
}

export interface PullRequestContextGateway {
  listPromotions(repository: string, query: PromotionQuery): Promise<Result<PullRequest[], GitHubError>>;
  listCarriedPullRequests(
    repository: string, featureBase: string, commits: ReadonlySet<string>,
  ): Promise<Result<PromotionFeature[], GitHubError>>;
  listReviewThreads(repository: string, pullRequest: number): Promise<Result<ReviewThread[], GitHubError>>;
}

interface GitHubConnection<T> {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

interface ReviewThreadNode {
  id: string;
  isResolved: boolean;
  isOutdated: boolean;
  comments: GitHubConnection<ReviewComment>;
}

const THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $endCursor) {
        nodes {
          id isResolved isOutdated
          comments(first: 100) { nodes { body url } pageInfo { hasNextPage endCursor } }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

const COMMENTS_QUERY = `query($thread: ID!, $cursor: String!) {
  node(id: $thread) {
    ... on PullRequestReviewThread {
      comments(first: 100, after: $cursor) { nodes { body url } pageInfo { hasNextPage endCursor } }
    }
  }
}`;

const MERGED_FEATURES_QUERY = `query($owner: String!, $name: String!, $branch: String!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: 100, states: MERGED, baseRefName: $branch, after: $endCursor) {
      nodes { number title url mergeCommit { oid } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const PROMOTION_FIELDS = "number,title,url,author,state,isDraft,baseRefName,headRefOid,updatedAt,mergedAt,isCrossRepository";

interface GitHubPromotion {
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
  isCrossRepository: boolean;
}

const STATES: Record<GitHubPromotion["state"], PullRequestState> = {
  OPEN: "open",
  CLOSED: "closed",
  MERGED: "merged",
};

export class GhCliPullRequestContextGateway implements PullRequestContextGateway {
  constructor(private readonly gh: RunGh = runGh) {}

  async listPromotions(repository: string, query: PromotionQuery): Promise<Result<PullRequest[], GitHubError>> {
    const order = query.state === "open" ? "draft:false sort:updated-desc" : "sort:updated-desc";
    const result = await this.json<GitHubPromotion[]>([
      "pr", "list", "--repo", repository, "--state", query.state, "--head", query.fromBranch,
      "--search", order, "--limit", String(query.limit), "--json", PROMOTION_FIELDS,
    ]);
    if (!result.ok) return result;
    return ok(result.value
      .filter((entry) => !entry.isCrossRepository && entry.baseRefName !== query.fromBranch)
      .map((entry) => ({
        number: entry.number,
        title: entry.title,
        url: entry.url,
        author: entry.author?.login ?? "ghost",
        state: STATES[entry.state],
        isDraft: entry.isDraft,
        baseBranch: entry.baseRefName,
        headSha: entry.headRefOid,
        updatedAt: entry.updatedAt,
        mergedAt: entry.mergedAt,
      })));
  }

  async listCarriedPullRequests(
    repository: string, featureBase: string, commits: ReadonlySet<string>,
  ): Promise<Result<PromotionFeature[], GitHubError>> {
    if (commits.size === 0) return ok([]);
    type FeaturePage = { data: { repository: { pullRequests: GitHubConnection<
      PromotionFeature & { mergeCommit: { oid: string } | null }
    > } | null } };
    const result = await this.json<FeaturePage[]>([
      "api", "graphql", "--paginate", "--slurp", "-f", `query=${MERGED_FEATURES_QUERY}`,
      ...repoFields(repository), "-f", `branch=${featureBase}`,
    ]);
    if (!result.ok) return result;
    const features = result.value.flatMap((page) => page.data.repository?.pullRequests.nodes ?? []);
    return ok(features
      .filter(({ mergeCommit }) => mergeCommit !== null && commits.has(mergeCommit.oid))
      .map(({ number, title, url }) => ({ number, title, url })));
  }

  async listReviewThreads(repository: string, pullRequest: number): Promise<Result<ReviewThread[], GitHubError>> {
    type ThreadPage = { data: { repository: { pullRequest: { reviewThreads: GitHubConnection<ReviewThreadNode> } | null } | null } };
    const result = await this.json<ThreadPage[]>([
      "api", "graphql", "--paginate", "--slurp", "-f", `query=${THREADS_QUERY}`,
      ...repoFields(repository), "-F", `number=${pullRequest}`,
    ]);
    if (!result.ok) return result;
    if (!result.value[0]?.data.repository?.pullRequest) return err({ kind: "not-found" });
    const threads: ReviewThread[] = [];
    for (const page of result.value) {
      for (const thread of page.data.repository?.pullRequest?.reviewThreads.nodes ?? []) {
        if (thread.isResolved || thread.isOutdated) continue;
        const comments = [...thread.comments.nodes];
        let { endCursor } = thread.comments.pageInfo;
        while (endCursor && thread.comments.pageInfo.hasNextPage) {
          const more = await this.json<{ data: { node: { comments: GitHubConnection<ReviewComment> } | null } }>([
            "api", "graphql", "-f", `query=${COMMENTS_QUERY}`, "-f", `thread=${thread.id}`, "-f", `cursor=${endCursor}`,
          ]);
          if (!more.ok) return more;
          const next = more.value.data.node?.comments;
          if (!next) break;
          comments.push(...next.nodes);
          endCursor = next.pageInfo.hasNextPage ? next.pageInfo.endCursor : null;
        }
        threads.push({ isResolved: thread.isResolved, isOutdated: thread.isOutdated, comments });
      }
    }
    return ok(threads);
  }

  private async json<T>(args: string[]): Promise<Result<T, GitHubError>> {
    const result = await this.gh(args);
    if (result.kind === "not-installed") return err({ kind: "unavailable", message: "Install the GitHub CLI (gh) and run gh auth login." });
    if (result.exitCode !== 0) {
      const message = result.stderr.trim() || "Could not read PR context from GitHub.";
      if (/HTTP 404|Could not resolve to a Repository/i.test(message)) return err({ kind: "not-found" });
      return err({ kind: "unavailable", message });
    }
    try {
      // SAFETY: the requested gh fields and GraphQL selections define these response shapes.
      return ok(JSON.parse(result.stdout) as T);
    } catch {
      return err({ kind: "unavailable", message: "GitHub returned unreadable PR context." });
    }
  }
}

function repoFields(repository: string): string[] {
  const [owner, name] = repository.split("/");
  return ["-f", `owner=${owner}`, "-f", `name=${name}`];
}

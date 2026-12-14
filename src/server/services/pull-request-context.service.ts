import type { Revision } from "../../shared/explanation.js";
import type { GitHubError, PullRequest, PullRequestDetail } from "../domain/github.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import type { PromotionFeature, PromotionQuery, PullRequestContextGateway } from "../gateways/pull-request-context.gateway.js";
import { ok, type Result } from "../lib/result.js";

export interface Promotion {
  fromBranch: string;
  toBranch: string;
  pullRequests: PromotionFeature[];
}

export function isPromotion(pullRequest: PullRequestDetail, watchedBase: string): boolean {
  return !pullRequest.isCrossRepository
    && pullRequest.headBranch === watchedBase && pullRequest.baseBranch !== watchedBase;
}

export class PullRequestContext {
  constructor(
    private readonly github: Pick<GitHubGateway, "getPullRequestCommits">,
    private readonly context: PullRequestContextGateway,
  ) {}

  listPromotions(repository: string, query: PromotionQuery): Promise<Result<PullRequest[], GitHubError>> {
    return this.context.listPromotions(repository, query);
  }

  async promotion(
    repository: string, pullRequest: PullRequestDetail, watchedBase: string,
  ): Promise<Result<Promotion | null, GitHubError>> {
    if (!isPromotion(pullRequest, watchedBase)) return ok(null);
    const commits = await this.github.getPullRequestCommits(repository, pullRequest.number);
    if (!commits.ok) return commits;
    const features = await this.context.listCarriedPullRequests(repository, watchedBase, new Set(commits.value));
    if (!features.ok) return features;
    return ok({
      fromBranch: pullRequest.headBranch,
      toBranch: pullRequest.baseBranch,
      pullRequests: features.value,
    });
  }

  async suggestions(repository: string, pullRequest: number): Promise<Result<Revision["unappliedSuggestions"], GitHubError>> {
    const threads = await this.context.listReviewThreads(repository, pullRequest);
    if (!threads.ok) return threads;
    const links = threads.value.flatMap((thread) =>
      thread.isResolved || thread.isOutdated ? [] : thread.comments.flatMap(({ body, url }) =>
        Array.from({ length: countSuggestions(body) }, () => url)));
    return ok({ count: links.length, links });
  }
}

function countSuggestions(body: string): number {
  let fence: { language: string; marker: string } | undefined;
  let count = 0;

  for (const line of body.split(/\r?\n/)) {
    const parts = /^ {0,3}(`{3,}|~{3,})([^\r\n]*?)\s*$/.exec(line);
    if (!parts?.[1]) continue;
    const marker = parts[1];
    const language = (parts[2] ?? "").trim();
    if (!fence) {
      fence = { language, marker };
    } else if (!language && marker.startsWith(fence.marker)) {
      if (fence.language === "suggestion") count++;
      fence = undefined;
    }
  }

  return count;
}

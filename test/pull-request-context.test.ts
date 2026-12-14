import { afterEach, describe, expect, test } from "vitest";
import type { GhResult } from "../src/server/gateways/gh-cli.gateway.js";
import { GhCliPullRequestContextGateway } from "../src/server/gateways/pull-request-context.gateway.js";
import sample from "./fixtures/explanations/learner-search.v1.json" with { type: "json" };
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

const pulls = "/api/watched-repos/acme/pathways/pull-requests";
const promotionCommit = "4".repeat(40);
const baseCommit = "a".repeat(40);

afterEach(stopAll);

function ghReply(value: unknown): GhResult {
  return { kind: "exited", exitCode: 0, stdout: JSON.stringify(value), stderr: "" };
}

function recordedPromotions() {
  const repositories = FakeGitHub.recorded();
  const record = repositories[0]!;
  const promotion = record.pullRequests.find(({ number }) => number === 103)!;
  record.details![103] = {
    baseSha: baseCommit, description: "Promote QA to production.", headBranch: "qa",
    commits: [promotionCommit, promotion.headSha], changedFiles: {}, files: {},
  };
  return { promotion, repositories };
}

describe("PR context", () => {
  test("shows a promotion and the feature PRs it carries without offering a Build", async () => {
    const { promotion, repositories } = recordedPromotions();
    const gateway = new GhCliPullRequestContextGateway(async (args) => {
      if (args[0] === "pr") {
        const { title, number, url, headSha, updatedAt } = promotion;
        const result = {
          title, number, url, headRefOid: headSha, updatedAt, author: { login: "teammate-lee" }, state: "OPEN",
          isDraft: false, baseRefName: "main", mergedAt: null, isCrossRepository: false,
        };
        return ghReply([result, { ...result, number: 200, isCrossRepository: true }]);
      }
      if (args.some((arg) => arg.startsWith("query=") && arg.includes("mergeCommit"))) {
        return ghReply([{ data: { repository: { pullRequests: { nodes: [{
          number: 95, title: "Add Terraform module for the ingest queue", url: "https://github.com/acme/pathways/pull/95",
          mergeCommit: { oid: promotionCommit },
        }, {
          number: 97, title: "Older feature already in production", url: "https://github.com/acme/pathways/pull/97",
          mergeCommit: { oid: "7".repeat(40) },
        }] } } } }]);
      }
      throw new Error(`Unexpected gh read: ${args.join(" ")}`);
    });
    const app = await startAgentWatch({ github: new FakeGitHub(repositories), pullRequestContext: gateway });
    await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });

    const list = await app.get(pulls);
    expect(list.status).toBe(200);
    expect(list.body.pullRequests).toEqual(expect.arrayContaining([expect.objectContaining({ number: 103, promotion: true })]));
    expect(list.body.pullRequests.map((entry: { number: number }) => entry.number)).not.toContain(200);
    expect(await app.get(`${pulls}/103/explanation`)).toMatchObject({
      status: 200,
      body: {
        explanation: null, promotion: {
          fromBranch: "qa", toBranch: "main", pullRequests: [{
            number: 95, title: "Add Terraform module for the ingest queue", url: "https://github.com/acme/pathways/pull/95",
          }],
        },
      },
    });
    expect(await app.get(`${pulls}/103/build-estimate`)).toMatchObject({
      status: 409, body: { error: { code: "promotion-pr" } },
    });
    expect(await app.post(`${pulls}/103/build`, { headSha: promotion.headSha })).toMatchObject({
      status: 409, body: { error: { code: "promotion-pr" } },
    });
  });

  test("shows a mixed-purpose PR and counts live, unresolved review suggestions in its Explanation", async () => {
    const firstUrl = "https://github.com/acme/pathways/pull/101#discussion_r20";
    const secondUrl = "https://github.com/acme/pathways/pull/101#discussion_r21";
    const rejectedUrl = "https://github.com/acme/pathways/pull/101#discussion_r99";
    const suggestion = "```suggestion\nProposed changed line\n```";
    const gateway = new GhCliPullRequestContextGateway(async (args) => {
      if (args[0] === "pr") return ghReply([]);
      if (args.some((arg) => arg.startsWith("query=") && arg.includes("reviewThreads"))) {
        return ghReply([{ data: { repository: { pullRequest: { reviewThreads: { nodes: [
          { id: "live", isResolved: false, isOutdated: false, comments: {
            nodes: [{ body: suggestion, url: firstUrl }, { body: "Plain discussion", url: rejectedUrl }],
            pageInfo: { hasNextPage: true, endCursor: "cursor" },
          } },
          { id: "already-resolved", isResolved: true, isOutdated: false, comments: {
            nodes: [{ body: suggestion, url: rejectedUrl }], pageInfo: { hasNextPage: false, endCursor: null },
          } },
          { id: "outdated", isResolved: false, isOutdated: true, comments: {
            nodes: [{ body: suggestion, url: rejectedUrl }], pageInfo: { hasNextPage: false, endCursor: null },
          } },
        ] } } } } }]);
      }
      if (args.includes("thread=live") && args.includes("cursor=cursor")) {
        return ghReply({ data: { node: { comments: {
          nodes: [{ body: suggestion, url: secondUrl }, { body: "```suggestion\nUnclosed fence", url: rejectedUrl }],
          pageInfo: { hasNextPage: false, endCursor: null },
        } } } });
      }
      throw new Error(`Unexpected gh read: ${args.join(" ")}`);
    });
    const app = await startAgentWatch({ pullRequestContext: gateway });
    await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    const explanation = {
      ...sample, revisions: [{ ...sample.revisions[0], mixedPurpose: true }],
    };
    expect(await app.post("/api/explanations/open", explanation)).toMatchObject({
      status: 200, body: { check: { passed: true } },
    });

    expect(await app.get(pulls)).toMatchObject({
      status: 200, body: { pullRequests: expect.arrayContaining([expect.objectContaining({ number: 101, mixedPurpose: true })]) },
    });
    expect(await app.get(`${pulls}/101/explanation`)).toMatchObject({
      status: 200, body: { mixedPurpose: true, unappliedSuggestions: { count: 2, links: [firstUrl, secondUrl] } },
    });
  });
});

import { afterEach, describe, expect, test } from "vitest";
import type { PullRequest } from "../src/server/domain/github.js";
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

afterEach(stopAll);

describe("PR list", () => {
  test("lists a Watched repo's open PRs waiting for review, each Not yet explained and linked to GitHub", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });

    const response = await agentWatch.get("/api/watched-repos/acme/pathways/pull-requests?state=open");

    expect(response.status).toBe(200);
    expect(response.body.pullRequests).toEqual([
      {
        number: 104,
        title: "Raise graph database instance size",
        url: "https://github.com/acme/pathways/pull/104",
        author: "agent-sam",
        headSha: "4b1d2c3e4f5061728394a5b6c7d8e9f001122334",
        updatedAt: "2026-12-07T10:30:00Z",
        mergedAt: null,
        explanation: { state: "not-yet-explained" },
      },
      {
        number: 101,
        title: "Add cohort filter to learner search",
        url: "https://github.com/acme/pathways/pull/101",
        author: "agent-alex",
        headSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
        updatedAt: "2026-12-06T18:45:00Z",
        mergedAt: null,
        explanation: { state: "not-yet-explained" },
      },
    ]);
  });

  test("reaches the Watched repo's merged PRs, most recently merged first", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });

    const response = await agentWatch.get("/api/watched-repos/acme/pathways/pull-requests?state=merged");

    expect(response.status).toBe(200);
    expect(
      response.body.pullRequests.map((pr: { number: number; mergedAt: string }) => [pr.number, pr.mergedAt]),
    ).toEqual([
      [97, "2026-12-03T15:00:00Z"],
      [95, "2026-12-01T12:00:00Z"],
    ]);
  });

  test("finds an open PR waiting for review behind more than a page of newer drafts", async () => {
    const drafts = range(1, 100).map((n) =>
      pullRequest(n, { isDraft: true, updatedAt: hoursAfter(EPOCH, 200 - n) }),
    );
    const ready = pullRequest(500, { updatedAt: EPOCH });
    const agentWatch = await startAgentWatch({ github: busyRepo([...drafts, ready]) });
    await agentWatch.post("/api/watched-repos", { repo: "acme/busy" });

    const response = await agentWatch.get("/api/watched-repos/acme/busy/pull-requests?state=open");

    expect(response.body.pullRequests.map((pr: { number: number }) => pr.number)).toEqual([500]);
  });

  test("shows the most recent merge even when its PR was opened before fifty others", async () => {
    // gh lists newest-opened first, so PR 1 (opened first, merged last) comes last.
    const others = range(2, 60)
      .reverse()
      .map((n) => merged(n, hoursAfter(EPOCH, n)));
    const mergedLast = merged(1, hoursAfter(EPOCH, 100));
    const agentWatch = await startAgentWatch({ github: busyRepo([...others, mergedLast]) });
    await agentWatch.post("/api/watched-repos", { repo: "acme/busy" });

    const response = await agentWatch.get("/api/watched-repos/acme/busy/pull-requests?state=merged");

    expect(response.body.pullRequests[0].number).toBe(1);
  });

  test("leaves out older merges rather than skip any, when old PRs were updated more recently", async () => {
    // 60 PRs merged long ago but commented on today, and 50 merged in the last days.
    const commentedOn = range(1, 60).map((n) => ({
      ...merged(n, hoursAfter(EPOCH, n)),
      updatedAt: hoursAfter(EPOCH, 1000 + n),
    }));
    const recent = range(101, 150).map((n) => merged(n, hoursAfter(EPOCH, n)));
    const agentWatch = await startAgentWatch({ github: busyRepo([...commentedOn, ...recent]) });
    await agentWatch.post("/api/watched-repos", { repo: "acme/busy" });

    const response = await agentWatch.get("/api/watched-repos/acme/busy/pull-requests?state=merged");

    // The 100 most recently updated are the 60 commented-on and merges 111-150, so merges
    // 101-110 are out of reach: listing anything merged before them would skip them.
    expect(response.body.pullRequests.map((pr: { number: number }) => pr.number)).toEqual(range(111, 150).reverse());
  });
});

const EPOCH = "2026-11-01T00:00:00Z";

function hoursAfter(time: string, hours: number): string {
  return new Date(Date.parse(time) + hours * 3_600_000).toISOString().replace(".000Z", "Z");
}

function range(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

function pullRequest(number: number, overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    number,
    title: `Change ${number}`,
    url: `https://github.com/acme/busy/pull/${number}`,
    author: "agent-sam",
    state: "open",
    isDraft: false,
    baseBranch: "main",
    headSha: number.toString(16).padStart(40, "0"),
    updatedAt: EPOCH,
    mergedAt: null,
    ...overrides,
  };
}

function merged(number: number, mergedAt: string): PullRequest {
  return pullRequest(number, { state: "merged", mergedAt, updatedAt: mergedAt });
}

/** A Watched repo with more PRs than agentWatch fetches at once, in gh's newest-opened-first order. */
function busyRepo(pullRequests: PullRequest[]): FakeGitHub {
  return new FakeGitHub([
    { id: "acme/busy", url: "https://github.com/acme/busy", defaultBranch: "main", pullRequests },
  ]);
}

import { afterEach, describe, expect, test } from "vitest";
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
});

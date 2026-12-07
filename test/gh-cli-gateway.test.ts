import { afterEach, describe, expect, test } from "vitest";
import recorded from "./fixtures/gh/recordings.json" with { type: "json" };
import { GhCliGateway, type GhResult } from "../src/server/gateways/gh-cli.gateway.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

afterEach(stopAll);

/** Answers each gh command with what the real gh printed for it. */
function recordedGh(args: string[]): Promise<GhResult> {
  const recording = recorded.recordings.find((r) => JSON.stringify(r.args) === JSON.stringify(args));
  if (!recording) throw new Error(`No gh recording for: gh ${args.join(" ")}`);
  return Promise.resolve({ kind: "exited", ...recording });
}

describe("reading GitHub through the Teammate's gh login", () => {
  test("a Watched repo added without a Base branch uses GitHub's default branch", async () => {
    const agentWatch = await startAgentWatch({ github: new GhCliGateway(recordedGh) });

    const response = await agentWatch.post("/api/watched-repos", { repo: "notsourab/agentWatch" });

    expect(response.body).toEqual({
      repo: "notsourab/agentWatch",
      url: "https://github.com/notsourab/agentWatch",
      baseBranch: "main",
    });
  });

  test("a Watched repo's merged PRs are read from gh", async () => {
    const agentWatch = await startAgentWatch({ github: new GhCliGateway(recordedGh) });
    await agentWatch.post("/api/watched-repos", { repo: "notsourab/agentWatch" });

    const response = await agentWatch.get("/api/watched-repos/notsourab/agentWatch/pull-requests?state=merged");

    expect(response.body.pullRequests).toEqual([
      {
        number: 18,
        title: "Add glossary, ADRs and pedagogy research behind the agentWatch spec",
        url: "https://github.com/notsourab/agentWatch/pull/18",
        author: "notsourab",
        headSha: "9651db5155e4fbb169753869afbc96d9f95ac400",
        updatedAt: "2026-12-07T19:12:24Z",
        mergedAt: "2026-12-07T19:12:24Z",
        explanation: { state: "not-yet-explained" },
      },
    ]);
  });

  test("a repo gh can't resolve is reported as not found", async () => {
    const agentWatch = await startAgentWatch({ github: new GhCliGateway(recordedGh) });

    const response = await agentWatch.post("/api/watched-repos", { repo: "acme-nonexistent-zz/nope" });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("repo-not-found");
  });

  test("without gh installed, the Teammate is told to install it", async () => {
    const missingGh = () => Promise.resolve<GhResult>({ kind: "not-installed" });
    const agentWatch = await startAgentWatch({ github: new GhCliGateway(missingGh) });

    const response = await agentWatch.post("/api/watched-repos", { repo: "notsourab/agentWatch" });

    expect(response.status).toBe(502);
    expect(response.body.error.message).toMatch(/install the GitHub CLI/i);
  });
});

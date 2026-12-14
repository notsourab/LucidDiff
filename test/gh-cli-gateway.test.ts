import { afterEach, describe, expect, test } from "vitest";
import sample from "./fixtures/explanations/learner-search.v1.json" with { type: "json" };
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


test("checks a PR snapshot using paginated changed paths, commit IDs and file contents from gh", async () => {
  const head = sample.revisions[0]!.commit;
  const base = "b".repeat(40);
  const old = "a".repeat(40);
  const repo = "repos/acme/pathways";
  const replies: Record<string, unknown> = {
    ["repo view acme/pathways --json nameWithOwner,url,defaultBranchRef"]: {
      nameWithOwner: "acme/pathways", url: "https://github.com/acme/pathways", defaultBranchRef: { name: "qa" },
    },
    [`api ${repo}/pulls/101`]: {
      number: 101, title: "Add cohort filter", html_url: "https://github.com/acme/pathways/pull/101",
      user: { login: "agent-alex" }, state: "open", draft: false,
      base: { ref: "qa", sha: base }, head: { ref: "filter", sha: head }, body: "Closes #72",
      updated_at: "2026-12-06T18:45:00Z", merged_at: null,
    },
    [`api --paginate --slurp ${repo}/pulls/101/commits?per_page=100`]: [[{ sha: old }], [{ sha: head }]],
    [`api --paginate --slurp ${repo}/pulls/101/files?per_page=100`]: [
      [{ filename: "src/learners/search.ts", previous_filename: "src/learners/find.ts" }],
      [{ filename: "test/learners/search.test.ts", status: "added", additions: 5, deletions: 0 },
        { filename: "src/previous-search.ts", status: "removed", additions: 0, deletions: 6 }],
    ],
    [`api ${repo}/compare/${base}...${old}?per_page=1`]: { files: [{ filename: "src/learners/find.ts" }] },
    [`api -H Accept: application/vnd.github.object+json ${repo}/contents/src/learners/search.ts?ref=${head}`]: {
      type: "file", encoding: "base64", content: Buffer.from("one\ntwo\nthree\n").toString("base64"),
    },
    [`api -H Accept: application/vnd.github.object+json ${repo}/contents/src/learners/find.ts?ref=${old}`]: {
      type: "file", encoding: "base64", content: Buffer.from("previous search\n").toString("base64"),
    },
    [`api -H Accept: application/vnd.github.object+json ${repo}/contents/src/learners?ref=${head}`]: {
      type: "dir", entries: [{ name: "search.ts", type: "file" }],
    },
  };
  const cli = async (args: string[]): Promise<GhResult> => {
    const reply = replies[args.join(" ")];
    if (!reply) throw new Error(`Missing canned gh reply for ${args.join(" ")}`);
    return { kind: "exited", exitCode: 0, stdout: JSON.stringify(reply), stderr: "" };
  };
  const app = await startAgentWatch({ github: new GhCliGateway(cli) });
  await app.post("/api/watched-repos", { repo: "acme/pathways" });
  const path = "/api/watched-repos/acme/pathways/pull-requests/101/explanation/check";

  expect(await app.post(path, sample)).toMatchObject({
    status: 200,
    body: { passed: true, checks: [{ coverage: { ratio: 1 / 3 }, fileOverview: [{ nodes: [
      { id: "src/learners/search.ts", change: "changed", previousPath: "src/learners/find.ts" },
      { id: "test/learners/search.test.ts", change: "added", fileStats: { additions: 5, deletions: 0 } },
      { id: "src/previous-search.ts", change: "removed", fileStats: { additions: 0, deletions: 6 } },
    ] }] }] },
  });

  const document = structuredClone(sample);
  const revision = document.revisions[0]!;
  revision.commit = old;
  revision.delivered[0]!.references = [{ file: "src/learners/find.ts", commit: old, startLine: 1, endLine: 1 }];
  revision.outOfScope = [];
  revision.uncertainty = [];
  revision.risks = [];
  revision.blocks = [];
  revision.quiz = [];
  expect(await app.post(path, document)).toMatchObject({
    status: 200,
    body: { passed: true, checks: [{ coverage: { ratio: 1 } }] },
  });

  revision.commit = head;
  revision.delivered[0]!.references[0]!.file = "src/learners";
  revision.delivered[0]!.references[0]!.commit = head;
  expect(await app.post(path, document)).toMatchObject({
    status: 200,
    body: { passed: false, checks: [{ claims: [
      { id: "search-filter", passed: false, reasons: [expect.stringContaining("does not exist")] },
    ] }] },
  });
});

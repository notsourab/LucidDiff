import { execFile } from "node:child_process";
import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import type { PullRequestDetail } from "../src/server/domain/github.js";
import type { BuildInput, BuilderGateway } from "../src/server/gateways/builder.gateway.js";
import { err, ok } from "../src/server/lib/result.js";
import type { Revision } from "../src/shared/explanation.js";
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll, type TestAgentWatch } from "./support/harness.js";

const REPO = "/api/watched-repos/acme/pathways";
const PR = `${REPO}/pull-requests/101`;
const BUILDER_SETTINGS = "/api/settings/builder";
const FILE = "search.ts";
const BEFORE = "export const pageSize = 10;\n";
const AFTER = "export const pageSize = 25;\n";
const PATCH = "@@ -1 +1 @@\n-export const pageSize = 10;\n+export const pageSize = 25;";
const exec = promisify(execFile);
const directories: string[] = [];

afterEach(async () => {
  await stopAll();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

it("estimates before Refresh, reports its progress and saves a Checked Revision for the exact head", async () => {
  let worktree: string | undefined;
  let release: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const { app, clone, headSha, baseSha } = await setup({
    async build(input, settings) {
      worktree = input.worktreePath;
      if (input.baseBranch !== "qa" || input.repository !== "acme/pathways" || input.pullRequest.number !== 101
        || input.previousRevision !== null || !input.procedure.includes("application-code")
        || !input.procedure.includes("pr-description") || settings.command.join(" ") !== "fake-builder --read-only"
        || input.changedFiles[0]?.patch !== PATCH
        || await git(worktree, "rev-parse", "HEAD") !== input.pullRequest.headSha
        || await readFile(join(worktree, FILE), "utf8") !== AFTER) {
        throw new Error("Builder received the wrong procedure or checkout.");
      }
      await wait;
      return cannedRevision(input);
    },
  });
  const estimate = await app.get(`${PR}/build-estimate`);
  expect(estimate).toMatchObject({ status: 200, body: { headSha, changedFiles: 1, changedLines: 2, skip: false } });
  expect(estimate.body.estimatedTokens).toBeGreaterThan(0);
  expect((await app.get(`${PR}/explanation`)).body.explanation).toBeNull();

  const start = await app.post(`${PR}/build`, { headSha });
  const path = `${PR}/build/${start.body.id}`;
  try {
    expect(start).toMatchObject({ status: 202, body: { headSha, state: "preparing" } });
    await vi.waitFor(async () => expect((await app.get(path)).body.state).toBe("building"));
    const repeated = await app.post(`${PR}/build`, { headSha });
    expect(repeated.body.id).toBe(start.body.id);
  } finally {
    release?.();
  }
  await vi.waitFor(async () => expect((await app.get(path)).body).toMatchObject({ state: "complete", revision: 1 }));
  expect(await git(clone, "rev-parse", "HEAD")).toBe(baseSha);
  expect(await readFile(join(clone, FILE), "utf8")).toBe("local uncommitted work\n");
  expect(worktree).toBeDefined();
  await expect(lstat(worktree!)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await git(clone, "worktree", "list")).not.toContain("agentwatch-build-");

  const restarted = await app.restart();
  const shown = await restarted.get(`${PR}/explanation`);
  expect(shown).toMatchObject({
    status: 200,
    body: {
      explanation: { revisions: [{ number: 1, commit: headSha, issue: { source: "pr-description" } }] },
      coverage: { ratio: 1 },
    },
  });
  expect(await restarted.get(`${PR}/build-estimate`)).toMatchObject({
    status: 200,
    body: { estimatedTokens: 0, skip: true },
  });
  expect(await restarted.post(`${PR}/build`, { headSha })).toMatchObject({
    status: 200,
    body: { state: "skipped", revision: 1 },
  });
  expect(await restarted.get(BUILDER_SETTINGS)).toMatchObject({
    status: 200,
    body: { command: ["fake-builder", "--read-only"], clonePaths: { "acme/pathways": clone } },
  });
});

it("discards a Revision when its PR evidence fails the Check", async () => {
  const { app, headSha } = await setup({
    async build(input) {
      const revision = cannedRevision(input);
      revision.risks = [{ ...revision.delivered[0]!, id: "risk", severity: "high", challenged: false }];
      revision.delivered[0]!.references[0]!.startLine = 3;
      revision.delivered[0]!.references[0]!.endLine = 3;
      return revision;
    },
    async challenge() { throw new Error("A failed Check must stop the Challenge."); },
  });
  const start = await app.post(`${PR}/build`, { headSha });
  await vi.waitFor(async () => expect((await app.get(`${PR}/build/${start.body.id}`)).body).toMatchObject({
    state: "failed",
    error: expect.stringContaining("failed its Check"),
  }));
  expect((await app.get(`${PR}/explanation`)).body.explanation).toBeNull();
});

it("reports a clear builder failure and rejects an estimate for an older head", async () => {
  const { app, headSha } = await setup({
    async build() { throw new Error("The builder timed out."); },
  });
  expect(await app.post(`${PR}/build`, { headSha: "0".repeat(40) })).toMatchObject({
    status: 409,
    body: { error: { code: "head-changed" } },
  });
  const start = await app.post(`${PR}/build`, { headSha });
  await vi.waitFor(async () => expect((await app.get(`${PR}/build/${start.body.id}`)).body).toMatchObject({
    state: "failed",
    error: "The builder timed out.",
  }));
  expect((await app.get(`${PR}/explanation`)).body.explanation).toBeNull();
});

it("drops refuted high-severity Risks and marks only surviving high-severity Risks as Challenged", async () => {
  const { app, clone, headSha } = await setup({
    async build(input) {
      const revision = cannedRevision(input);
      const references = revision.delivered[0]!.references;
      revision.risks = [
        { id: "refuted", text: "Page size could be zero.", references, severity: "high", challenged: false },
        { id: "survivor", text: "Larger pages may exceed a request deadline.", references, severity: "high", challenged: false },
        { id: "low", text: "Larger pages occupy more space.", references, severity: "low", challenged: true },
      ];
      return revision;
    },
    async challenge(input) {
      if (input.model !== "local-sonnet" || !input.procedure.includes("committed code alone")
        || input.risk.severity !== "high" || await git(input.worktreePath, "rev-parse", "HEAD") !== input.pullRequest.headSha) {
        throw new Error("Challenge received the wrong model, Risk or checkout.");
      }
      return { refuted: input.risk.id === "refuted" };
    },
  });
  expect(await app.get(BUILDER_SETTINGS)).toMatchObject({ status: 200, body: { challengeModel: "sonnet" } });
  expect(await app.put(BUILDER_SETTINGS, {
    command: ["fake-builder"], clonePaths: { "acme/pathways": clone }, challengeModel: "local-sonnet",
  })).toMatchObject({ status: 200, body: { challengeModel: "local-sonnet" } });
  const start = await app.post(`${PR}/build`, { headSha });
  await vi.waitFor(async () => expect((await app.get(`${PR}/build/${start.body.id}`)).body.state).toBe("complete"));
  const opened = await app.get(`${PR}/explanation`);
  expect(opened.status).toBe(200);
  expect(opened.body.explanation.revisions[0].risks).toMatchObject([
    { id: "survivor", challenged: true },
    { id: "low", challenged: false },
  ]);
});

function cannedRevision(input: BuildInput): Revision {
  const { revisionNumber, pullRequest } = input;
  const references = [{ file: FILE, commit: pullRequest.headSha, startLine: 1, endLine: 1 }];
  return {
    number: revisionNumber,
    commit: pullRequest.headSha,
    builder: { agent: "Fake builder", model: "Fixture" },
    issue: { source: "pr-description", title: pullRequest.title, body: pullRequest.description },
    asked: "Show more search results on each page.",
    delivered: [{ id: "page-size", text: "Search pages now return 25 results.", references }],
    outOfScope: [],
    uncertainty: [],
    risks: [],
    blocks: [{
      kind: "application-code",
      title: "Learner search",
      question: "How many results fit on a page?",
      claims: [{ id: "search-callers", text: "Learner search receives larger pages.", references }],
    }],
    unappliedSuggestions: { count: 0, links: [] },
    quiz: [],
  };
}

class BuildGitHub extends FakeGitHub {
  constructor(baseSha: string, headSha: string) {
    const repositories = FakeGitHub.recorded();
    const pr = repositories[0]!.pullRequests.find(({ number }) => number === 101)!;
    Object.assign(pr, { headSha, baseSha, headBranch: "page-size", description: "Show more results per page." });
    super(repositories);
    this.pr = pr as PullRequestDetail;
  }

  readonly pr: PullRequestDetail;

  override async getPullRequest(repository: string, number: number) {
    return repository === "acme/pathways" && number === 101 ? ok(this.pr) : err({ kind: "not-found" as const });
  }

  override async getPullRequestCommits() {
    return ok([this.pr.headSha]);
  }

  override async getChangedFiles() {
    return ok([{ path: FILE, patch: PATCH }]);
  }

  override async getFileAtCommit(_repository: string, path: string, commit: string) {
    return path === FILE && [this.pr.baseSha, this.pr.headSha].includes(commit)
      ? ok(commit === this.pr.baseSha ? BEFORE : AFTER)
      : err({ kind: "not-found" as const });
  }
}

async function setup(builder: BuilderGateway): Promise<{
  app: TestAgentWatch;
  clone: string;
  headSha: string;
  baseSha: string;
}> {
  const clone = await mkdtemp(join(tmpdir(), "agentwatch-git-fixture-"));
  directories.push(clone);
  await git(clone, "init", "-b", "qa");
  await git(clone, "config", "user.email", "tester@example.com");
  await git(clone, "config", "user.name", "agentWatch tests");
  await writeFile(join(clone, FILE), BEFORE);
  await git(clone, "add", FILE);
  await git(clone, "commit", "-m", "Initial search page size");
  const baseSha = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "-c", "page-size");
  await writeFile(join(clone, FILE), AFTER);
  await git(clone, "commit", "-am", "Increase search page size");
  const headSha = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "qa");
  await writeFile(join(clone, FILE), "local uncommitted work\n");

  const app = await startAgentWatch({ github: new BuildGitHub(baseSha, headSha), builder });
  expect((await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" })).status).toBe(201);
  expect((await app.put(BUILDER_SETTINGS, {
    command: ["fake-builder", "--read-only"],
    clonePaths: { "acme/pathways": clone },
  })).status).toBe(200);
  return { app, clone, headSha, baseSha };
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await exec("git", args, { cwd });
  return stdout.trim();
}

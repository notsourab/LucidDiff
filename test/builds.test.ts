import { execFile } from "node:child_process";
import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import type { PullRequestDetail } from "../src/server/domain/github.js";
import type { BuildInput, BuilderGateway } from "../src/server/gateways/builder.gateway.js";
import { err, ok } from "../src/server/lib/result.js";
import type { IssueSnapshot, Revision } from "../src/shared/explanation.js";
import { FakeGitHub } from "./support/fake-github.js";
import { startLucidDiff, stopAll, type TestLucidDiff } from "./support/harness.js";

const REPO = "/api/watched-repos/acme/pathways";
const PR = `${REPO}/pull-requests/101`;
const BUILDER_SETTINGS = "/api/settings/builder";
const FILE = "search.ts";
const BEFORE = "export const pageSize = 10;\n";
const AFTER = "export const pageSize = 25;\n";
const PATCH = "@@ -1 +1 @@\n-export const pageSize = 10;\n+export const pageSize = 25;";
const FILTER_FILE = "filter.ts";
const FILTER_CONTENT = "export const defaultCohort = 'active';\n";
const FILTER_PATCH = "@@ -0,0 +1 @@\n+export const defaultCohort = 'active';";
const exec = promisify(execFile);
const directories: string[] = [];

afterEach(async () => {
  await stopAll();
  vi.unstubAllEnvs();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

it.each([
  { preset: "claude-code", executable: "claude", agent: "Claude Code", challenge: "sonnet", model: "claude-fixture-model" },
  { preset: "codex", executable: "codex", agent: "Codex", challenge: "gpt-6-luna", model: "codex-fixture-model" },
])("runs the $agent preset and its configured Challenge through the installed executable", async (preset) => {
  const directory = await mkdtemp(join(tmpdir(), "luciddiff-preset-fixture-"));
  directories.push(directory);
  const executable = join(directory, preset.executable);
  await writeFile(executable, `#!/usr/bin/env node
const {readFileSync} = require("node:fs");
const args = process.argv.slice(2);
const stdin = readFileSync(0, "utf8");
const context = JSON.parse(stdin.slice(stdin.lastIndexOf("\\n{") + 1));
const model = args.find((arg) => arg.startsWith("--model="));
const flags = ${JSON.stringify(preset.preset === "claude-code"
    ? ["--print", "--restricted", "--strict-mcp-config", "--no-session-persistence"]
    : ["exec", "--ephemeral", "read-only", "--ignore-user-config"])};
if (!flags.every((flag) => args.includes(flag)) || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY) {
  process.exit(2);
}
const head = context.pullRequest.headSha;
const references = [{file:"search.ts", commit:head, startLine:1, endLine:1}];
const verdict = {refuted:false};
const revision = {
  number: context.revisionNumber,
  commit: head,
  issue: {source:"pr-description", title:"Search", body:"Increase page size"},
  asked:"Show more results",
  delivered: [{id:"more-results", text:"The page size increased.", references}],
  outOfScope:[],
  uncertainty:[],
  risks:[{id:"request-deadline", text:"Larger pages may exceed the request deadline.", severity:"high", references, challenged:false}],
  blocks:[{kind:"application-code", title:"Search", question:"How many results fit?", claims:[]}],
  unappliedSuggestions:{count:0, links:[]},
  quiz:[]
};
const expected = context.risk ? ${JSON.stringify(preset.challenge)} : ${JSON.stringify(preset.model)};
if (model !== "--model=" + expected) process.exit(3);
const result = JSON.stringify(context.risk ? verdict : revision);
process.stdout.write(${JSON.stringify(preset.executable)} === "claude"
  ? JSON.stringify({result, modelUsage:{[${JSON.stringify(preset.model)}]:{}}}) : result);
`, { mode: 0o755 });
  vi.stubEnv("PATH", directory + delimiter + process.env.PATH);
  vi.stubEnv("ANTHROPIC_API_KEY", "fake-environment-value");
  vi.stubEnv("OPENAI_API_KEY", "fake-environment-value");
  const { app, clone, headSha } = await setup();
  expect(await app.put(BUILDER_SETTINGS, {
    preset: preset.preset, model: preset.model, command: [], clonePaths: { "acme/pathways": clone },
  })).toMatchObject({
    status: 200,
    body: { preset: preset.preset, model: preset.model, challengeModel: preset.challenge },
  });

  await buildRevision(app, headSha, 1);
  expect((await app.get(`${PR}/explanation`)).body.explanation.revisions).toMatchObject([{
    builder: { agent: preset.agent, model: preset.model },
    risks: [{ id: "request-deadline", challenged: true }],
  }]);
});

it("runs a custom Build and Challenge without forwarding credentials from the server environment", async () => {
  const canaries = ["OPENAI_API_KEY", "ANTHROPIC_AUTH_TOKEN", "GH_TOKEN", "LUCIDDIFF_TEST_CREDENTIAL"];
  for (const key of canaries) vi.stubEnv(key, "synthetic-credential-canary");
  const command = ["node", "-e", `
const { readFileSync } = require("node:fs");
const canaries = ${JSON.stringify(canaries)};
if (!process.env.PATH || canaries.some((key) => key in process.env)) process.exit(2);
const input = JSON.parse(readFileSync(0, "utf8"));
if (input.risk) {
  process.stdout.write(JSON.stringify({ refuted: false }));
} else {
  const head = input.pullRequest.headSha;
  process.stdout.write(JSON.stringify({
    number: input.revisionNumber,
    commit: head,
    builder: { agent: "Custom fixture", model: "Test" },
    issue: { source: "pr-description", title: "Search", body: "Increase page size" },
    asked: "Show more results",
    delivered: [],
    outOfScope: [],
    uncertainty: [],
    risks: [{
      id: "request-deadline", text: "Larger pages may exceed the request deadline.", severity: "high", challenged: false,
      references: [{ file: "search.ts", commit: head, startLine: 1, endLine: 1 }],
    }],
    blocks: [],
    unappliedSuggestions: { count: 0, links: [] },
    quiz: [],
  }));
}`];
  const { app, clone, headSha } = await setup();
  expect(await app.put(BUILDER_SETTINGS, { preset: "custom", command, clonePaths: { "acme/pathways": clone } }))
    .toMatchObject({ status: 200 });

  await buildRevision(app, headSha, 1);
  expect((await app.get(`${PR}/explanation`)).body.explanation.revisions).toMatchObject([{
    builder: { agent: "Custom fixture", model: "Test" },
    risks: [{ id: "request-deadline", challenged: true }],
  }]);
});

it("supplies a linked GitHub Issue to the builder and preserves the PR-description fallback", async () => {
  const issue = {
    source: "issue", title: "Increase the learner search page size",
    body: "Return 25 learners at a time.",
    url: "https://github.com/acme/pathways/issues/72",
  } as const;
  const { app, github, headSha } = await setup({
    async build(input) {
      const revision = cannedRevision(input);
      if (input.revisionNumber === 1 && input.linkedIssue?.url !== issue.url) {
        throw new Error("The builder did not receive the linked Issue.");
      }
      if (input.revisionNumber === 2 && input.linkedIssue) {
        throw new Error("An unrelated Issue was forwarded.");
      }
      return revision;
    },
  });
  github.issues.set("acme/pathways#72", issue);
  github.issues.set("acme/private#17", { ...issue, url: "https://github.com/acme/private/issues/17" });
  github.issues.set("acme/pathways#90", { ...issue, url: "https://github.com/acme/pathways/issues/90" });
  github.issues.set("acme/pathways#91", { ...issue, url: "https://github.com/acme/pathways/issues/91" });
  github.pr.description = "See #90 for related context. Closes acme/pathways#72.";
  await buildRevision(app, headSha, 1);
  expect((await app.get(`${PR}/explanation`)).body.explanation.revisions[0].issue).toEqual(issue);

  github.pr.description = "See #90 for related context. Closes acme/private#17. Closes #999.\n```md\nFixes #91\n```";
  await buildRevision(app, headSha, 2, true);
  expect((await app.get(`${PR}/explanation`)).body.explanation.revisions[1].issue).toEqual({
    source: "pr-description", title: github.pr.title, body: github.pr.description,
  });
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

  const buildId = "50c0b3b6-1470-460c-b644-45f652c76e99";
  expect((await app.post(`${PR}/build`, { headSha, buildId: "../bad" })).status).toBe(400);
  const start = await app.post(`${PR}/build`, { headSha, buildId });
  const path = `${PR}/build/${buildId}`;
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
  expect(await git(clone, "worktree", "list")).not.toContain("luciddiff-build-");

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
    error: expect.stringMatching(/failed its Check.*page-size.*Line range 3–3 exceeds search\.ts/),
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

it("uses the last Checked Revision and only the new commits, then compares numbered Revisions", async () => {
  const { app, github, headSha, nextSha } = await setup({
    async build(input) {
      const revision = cannedRevision(input);
      if (input.revisionNumber === 2) {
        if (input.previousRevision?.number !== 1 || input.newCommits.join() !== input.pullRequest.headSha
          || input.changedFiles.length !== 1 || input.changedFiles[0]?.path !== FILTER_FILE) {
          throw new Error("An incremental Build must receive only the new commits and files.");
        }
        revision.delivered[0] = {
          ...input.previousRevision.delivered[0]!,
          text: "Search still returns 25 results per page with the default cohort.",
        };
      } else if (input.previousRevision || input.newCommits.length) {
        throw new Error("A full Build must analyze the complete PR with a fresh procedure.");
      }
      if (input.revisionNumber >= 2) {
        revision.delivered.push({
          id: "default-cohort",
          text: "Search selects the active cohort by default.",
          references: [{ file: FILTER_FILE, commit: input.pullRequest.headSha, startLine: 1, endLine: 1 }],
        });
      }
      return revision;
    },
  }, true);

  await buildRevision(app, headSha, 1);
  expect((await app.get(`${REPO}/pull-requests`)).body.pullRequests).toEqual(expect.arrayContaining([
    expect.objectContaining({ number: 101, explanation: { state: "explained", revision: 1, commit: headSha, newerCommits: false } }),
  ]));
  github.advance();
  expect((await app.get(`${REPO}/pull-requests`)).body.pullRequests).toEqual(expect.arrayContaining([
    expect.objectContaining({
      number: 101, explanation: { state: "not-yet-explained", revision: 1, commit: headSha, newerCommits: true },
    }),
  ]));
  expect((await app.get(`${PR}/explanation`)).body).toMatchObject({ revision: 1, newerCommits: true });
  const incremental = await app.get(`${PR}/build-estimate`);
  const full = await app.get(`${PR}/build-estimate?full=true`);
  expect(incremental.body).toMatchObject({ headSha: nextSha, mode: "incremental", changedFiles: 1, skip: false });
  expect(full.body).toMatchObject({ headSha: nextSha, mode: "full", changedFiles: 2, skip: false });
  expect(incremental.body.estimatedTokens).toBeLessThan(full.body.estimatedTokens);

  await buildRevision(app, nextSha!, 2);
  expect((await app.get(`${PR}/explanation`)).body).toMatchObject({
    revision: 2, newerCommits: false, explanation: { revisions: [{ number: 1 }, { number: 2 }] },
  });
  expect((await app.get(`${PR}/explanation?revision=1`)).body).toMatchObject({ revision: 1, newerCommits: true });
  expect(await app.get(`${PR}/revision-diff?from=1&to=2`)).toMatchObject({
    status: 200,
    body: {
      from: 1, to: 2,
      added: [{ id: "default-cohort", section: "Delivered" }],
      changed: expect.arrayContaining([{ before: expect.objectContaining({ id: "page-size" }), after: expect.objectContaining({ id: "page-size" }) }]),
    },
  });
  expect((await app.get(`${PR}/revision-diff?from=2&to=12`)).status).toBe(404);
  await buildRevision(app, nextSha!, 3, true);
  expect((await app.get(`${PR}/explanation`)).body).toMatchObject({
    revision: 3, explanation: { revisions: [{ number: 1 }, { number: 2 }, { number: 3, commit: nextSha }] },
  });
});

async function buildRevision(app: TestLucidDiff, headSha: string, revision: number, fullRebuild = false) {
  const start = await app.post(`${PR}/build`, { headSha, fullRebuild });
  expect(start.status).toBe(202);
  await vi.waitFor(async () => expect((await app.get(`${PR}/build/${start.body.id}`)).body)
    .toMatchObject({ state: "complete", revision }));
}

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
  constructor(baseSha: string, private readonly firstSha: string, private readonly nextSha?: string) {
    const repositories = FakeGitHub.recorded();
    const pr = repositories[0]!.pullRequests.find(({ number }) => number === 101)!;
    Object.assign(pr, { headSha: firstSha, baseSha, headBranch: "page-size", description: "Show more results per page." });
    super(repositories);
    this.pr = pr as PullRequestDetail;
  }

  readonly pr: PullRequestDetail;
  readonly issues = new Map<string, Extract<IssueSnapshot, { source: "issue" }>>();

  async getIssue(repository: string, number: number) {
    const issue = this.issues.get(`${repository}#${number}`);
    return issue ? ok(issue) : err({ kind: "not-found" as const });
  }


  advance() {
    if (!this.nextSha) throw new Error("The fixture does not have a second commit.");
    this.pr.headSha = this.nextSha;
  }

  override async getPullRequest(repository: string, number: number) {
    return repository === "acme/pathways" && number === 101 ? ok({ ...this.pr }) : err({ kind: "not-found" as const });
  }

  override async getPullRequestCommits() {
    return ok(this.pr.headSha === this.firstSha ? [this.firstSha] : [this.firstSha, this.pr.headSha]);
  }

  override async getChangedFiles(_repository: string, _pr: PullRequestDetail, commit: string) {
    const files = [{ path: FILE, patch: PATCH }];
    if (commit === this.nextSha) files.push({ path: FILTER_FILE, patch: FILTER_PATCH });
    return ok(files);
  }

  override async compareCommits(_repository: string, before: string, after: string) {
    if (before === this.firstSha && after === this.nextSha) {
      return ok({ descendant: true, files: [{ path: FILTER_FILE, patch: FILTER_PATCH }], commits: [after] });
    }
    return ok({ descendant: false, files: [], commits: [] });
  }

  override async getFileAtCommit(_repository: string, path: string, commit: string) {
    if (path === FILE && [this.pr.baseSha, this.firstSha, this.nextSha].includes(commit)) {
      return ok(commit === this.pr.baseSha ? BEFORE : AFTER);
    }
    if (path === FILTER_FILE && commit === this.nextSha) return ok(FILTER_CONTENT);
    return err({ kind: "not-found" as const });
  }
}

async function setup(builder?: BuilderGateway, addCommit = false): Promise<{
  app: TestLucidDiff;
  clone: string;
  headSha: string;
  baseSha: string;
  nextSha: string | undefined;
  github: BuildGitHub;
}> {
  const clone = await mkdtemp(join(tmpdir(), "luciddiff-git-fixture-"));
  directories.push(clone);
  await git(clone, "init", "-b", "qa");
  await git(clone, "config", "user.email", "tester@example.com");
  await git(clone, "config", "user.name", "LucidDiff tests");
  await writeFile(join(clone, FILE), BEFORE);
  await git(clone, "add", FILE);
  await git(clone, "commit", "-m", "Initial search page size");
  const baseSha = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "-c", "page-size");
  await writeFile(join(clone, FILE), AFTER);
  await git(clone, "commit", "-am", "Increase search page size");
  const headSha = await git(clone, "rev-parse", "HEAD");
  let nextSha: string | undefined;
  if (addCommit) {
    await writeFile(join(clone, FILTER_FILE), FILTER_CONTENT);
    await git(clone, "add", FILTER_FILE);
    await git(clone, "commit", "-m", "Default to active learners");
    nextSha = await git(clone, "rev-parse", "HEAD");
  }
  await git(clone, "switch", "qa");
  await writeFile(join(clone, FILE), "local uncommitted work\n");

  const github = new BuildGitHub(baseSha, headSha, nextSha);
  const app = await startLucidDiff({ github, ...(builder ? { builder } : {}) });
  expect((await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" })).status).toBe(201);
  expect((await app.put(BUILDER_SETTINGS, {
    command: ["fake-builder", "--read-only"],
    clonePaths: { "acme/pathways": clone },
  })).status).toBe(200);
  return { app, clone, headSha, baseSha, nextSha, github };
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await exec("git", args, { cwd });
  return stdout.trim();
}

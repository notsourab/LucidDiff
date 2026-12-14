import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import type { PullRequestDetail } from "../src/server/domain/github.js";
import type { BuildInput } from "../src/server/gateways/builder.gateway.js";
import { err, ok } from "../src/server/lib/result.js";
import type { Revision } from "../src/shared/explanation.js";
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

interface RecordedChange { path: string; before: string; after: string }

const REPO = "acme/pathways";
const API = `/api/watched-repos/${REPO}`;
const PLAN_URL = "https://github.com/acme/pathways/actions/runs/123";
const terraform = {
  path: "database.tf",
  before: 'resource "aws_neptune_cluster_instance" "graph" { instance_class = "db.r6g.large" }',
  after: 'resource "aws_neptune_cluster_instance" "graph" { instance_class = "db.r6g.xlarge" }',
};
const applicationCode = {
  path: "topology.ts",
  before: "export const maxSessions = 4;",
  after: "export const maxSessions = 8;",
};
const graphData = {
  path: "cohort-learners.cypher",
  before: "MATCH (l:Learner) RETURN l.id;",
  after: "MATCH (l:Learner) WHERE l.active = true RETURN l.id;",
};

const exec = promisify(execFile);
const clones: string[] = [];

afterEach(async () => {
  await stopAll();
  await Promise.all(clones.splice(0).map((clone) => rm(clone, { recursive: true, force: true })));
});

it.each([false, true])("builds a Checked Terraform Block with plan status (mixed change: %s)", async (mixed) => {
  const { app, head, prPath } = await fixture(
    104, mixed ? [terraform, applicationCode] : [terraform], mixed ? `Plan output: ${PLAN_URL}` : "Resize the Neptune instance.",
    (input) => {
      expect(input.procedure).toContain("consumers of changed resources or modules, rollout order");
      expect(input.procedure).toContain("alongside the application-code Block");
      const revision = emptyRevision(input);
      revision.blocks.push({
        kind: "infrastructure", title: "Graph database capacity", question: "Which resource changes size?",
        terraformPlan: mixed ? { status: "attached", url: PLAN_URL } : { status: "not-attached" },
        claims: [{
          id: "capacity",
          text: "The Neptune instance changes from large to xlarge. The ingestion worker continues using the same cluster endpoint.",
          references: [reference(terraform.path, head)],
        }],
      });
      if (mixed) {
        revision.blocks.push({
          kind: "application-code", title: "Session limit", question: "How many sessions can open at once?",
          claims: [{ id: "session-limit", text: "The application accepts eight concurrent sessions.", references: [reference(applicationCode.path, head)] }],
        });
      }
      return revision;
    },
  );

  const started = await app.post(`${prPath}/build`, { headSha: head });
  expect(started.status).toBe(202);
  await vi.waitFor(async () => expect((await app.get(`${prPath}/build/${started.body.id}`)).body.state).toBe("complete"));
  const response = await app.get(`${prPath}/explanation`);
  expect(response.body.check).toMatchObject({ passed: true, coverage: { ratio: 1 } });
  expect(response.body.explanation.revisions[0].blocks).toMatchObject([
    { kind: "infrastructure", terraformPlan: mixed ? { status: "attached", url: PLAN_URL } : { status: "not-attached" } },
    ...(mixed ? [{ kind: "application-code" }] : []),
  ]);
});

it("builds a Checked data-flow Block and states which Risks depend on data or rollout conditions", async () => {
  const { app, head, prPath } = await fixture(
    102, [graphData], "Use only active learners in downstream cohort materialization.",
    (input) => {
      expect(input.procedure).toContain("old and new code run together");
      expect(input.procedure).toContain("what changes for data already stored");
      expect(input.procedure).toContain("reviewLimit");
      const revision = emptyRevision(input);
      const references = [reference(graphData.path, input.pullRequest.headSha)];
      revision.blocks.push({
        kind: "data-flow",
        title: "Learner graph to cohort views",
        question: "Which learner IDs still reach a cohort?",
        claims: [{
          id: "active-cohort-input",
          text: "The cohort query reads Learner nodes from the graph and returns only active IDs. Reverting the query restores the broader result.",
          references,
        }],
      });
      revision.risks.push(
        {
          id: "missing-active-flag", severity: "medium", challenged: false, references,
          text: "Existing learners without an active flag will vanish from materialized cohorts.",
          reviewLimit: "The existing graph determines how many Learner nodes lack an active flag.",
        },
        {
          id: "overlapping-rollouts", severity: "medium", challenged: false, references,
          text: "Old and new materializers can publish different cohort memberships during rollout.",
          reviewLimit: "Whether old and new materializers overlap depends on the live rollout order.",
        },
      );
      return revision;
    },
  );

  const started = await app.post(`${prPath}/build`, { headSha: head });
  expect(started.status).toBe(202);
  await vi.waitFor(async () => expect((await app.get(`${prPath}/build/${started.body.id}`)).body.state).toBe("complete"));
  const response = await app.get(`${prPath}/explanation`);
  expect(response.body.check).toMatchObject({ passed: true, coverage: { ratio: 1 } });
  expect(response.body.explanation.revisions[0]).toMatchObject({
    blocks: [{ kind: "data-flow" }],
    risks: [
      { id: "missing-active-flag", reviewLimit: expect.stringContaining("existing graph") },
      { id: "overlapping-rollouts", reviewLimit: expect.stringContaining("rollout order") },
    ],
  });
});

it("does not save a Build that omits a data-flow Block for a changed graph query", async () => {
  const { app, head, prPath } = await fixture(102, [graphData], "Filter Learner nodes by active flag.", emptyRevision);
  const started = await app.post(`${prPath}/build`, { headSha: head });
  await vi.waitFor(async () => expect((await app.get(`${prPath}/build/${started.body.id}`)).body).toMatchObject({
    state: "failed",
    error: expect.stringContaining("no data-flow Block"),
  }));
  expect((await app.get(`${prPath}/explanation`)).body.explanation).toBeNull();
});

function reference(file: string, commit: string) {
  return { file, commit, startLine: 1, endLine: 1 };
}

function emptyRevision({ pullRequest: pr, revisionNumber }: BuildInput): Revision {
  return {
    number: revisionNumber, commit: pr.headSha, builder: { agent: "Fixture", model: "Recorded" },
    issue: { source: "pr-description", title: pr.title, body: pr.description },
    asked: pr.title, delivered: [], outOfScope: [], uncertainty: [], risks: [], blocks: [], quiz: [],
    unappliedSuggestions: { count: 0, links: [] },
  };
}

class ChangeGitHub extends FakeGitHub {
  constructor(private readonly pr: PullRequestDetail, private readonly changes: RecordedChange[]) {
    super();
  }

  override async getPullRequest(repository: string, number: number) {
    return repository === REPO && number === this.pr.number ? ok(this.pr) : err({ kind: "not-found" as const });
  }

  override async getPullRequestCommits() {
    return ok([this.pr.headSha]);
  }

  override async getChangedFiles() {
    return ok(this.changes.map(({ path, before, after }) => ({ path, patch: `@@ -1 +1 @@\n-${before}\n+${after}` })));
  }

  override async getFileAtCommit(_repository: string, path: string, commit: string) {
    const file = this.changes.find((change) => change.path === path);
    if (file && commit === this.pr.baseSha) return ok(file.before + "\n");
    if (file && commit === this.pr.headSha) return ok(file.after + "\n");
    return err({ kind: "not-found" as const });
  }
}

async function fixture(
  number: number, changes: RecordedChange[], description: string, revise: (input: BuildInput) => Revision,
) {
  const clone = await mkdtemp(join(tmpdir(), "agentwatch-block-fixture-"));
  clones.push(clone);
  await git(clone, "init", "-b", "qa");
  await git(clone, "config", "user.email", "test@example.com");
  await git(clone, "config", "user.name", "agentWatch tests");
  await Promise.all(changes.map((change) => writeFile(join(clone, change.path), change.before + "\n")));
  await git(clone, "add", ".");
  await git(clone, "commit", "-m", "Record Base branch");
  const baseSha = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "-c", "recorded-change");
  await Promise.all(changes.map((change) => writeFile(join(clone, change.path), change.after + "\n")));
  await git(clone, "commit", "-am", "Record feature change");
  const head = await git(clone, "rev-parse", "HEAD");
  const recorded = FakeGitHub.recorded()[0]!.pullRequests.find((pr) => pr.number === number)!;
  const github = new ChangeGitHub({ ...recorded, description, baseSha, headSha: head, headBranch: "recorded-change" }, changes);
  const app = await startAgentWatch({ github, builder: { async build(input) { return revise(input); } } });
  expect((await app.post("/api/watched-repos", { repo: REPO, baseBranch: "qa" })).status).toBe(201);
  expect((await app.put("/api/settings/builder", { command: ["fake-builder"], clonePaths: { [REPO]: clone } })).status).toBe(200);
  return { app, head, prPath: `${API}/pull-requests/${number}` };
}

async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec("git", args, { cwd });
  return stdout.trim();
}

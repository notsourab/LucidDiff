import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullRequestDetail } from "../src/server/domain/github.js";
import type { BuildInput, BuilderGateway } from "../src/server/gateways/builder.gateway.js";
import type { MapGitHubGateway } from "../src/server/gateways/map-github.gateway.js";
import { err, ok } from "../src/server/lib/result.js";
import { relationId, type ComponentKind, type MapComponent, type MapRelation } from "../src/shared/codebase-map.js";
import type { Revision } from "../src/shared/explanation.js";
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

const REPO = "acme/pathways";
const repoPath = `/api/watched-repos/${REPO}`;
const exec = promisify(execFile);
const clones: string[] = [];

interface Case {
  number: number;
  kind: ComponentKind;
  path: string;
  before: string;
  after: string;
  relation: MapRelation["kind"];
  question: string;
  claim: string;
  procedure: string;
}

const cases: Case[] = [
  {
    number: 104, kind: "infrastructure", path: "database.tf",
    before: "resource \"aws_neptune_cluster_instance\" \"graph\" { instance_class = \"db.r6g.large\" }\n",
    after: "resource \"aws_neptune_cluster_instance\" \"graph\" { instance_class = \"db.r6g.xlarge\" }\n",
    relation: "deploys", question: "Which cluster instance class does the deployment now use?",
    claim: "Terraform will use an xlarge instance for the graph cluster.",
    procedure: "deployment view of inputs, Terraform resources and their consumers",
  },
  {
    number: 102, kind: "data-flow", path: "learners.cypher",
    before: "MATCH (l:Learner) RETURN l.id;\n",
    after: "MATCH (l:Learner) WITH l WHERE l.active = true RETURN l.id;\n",
    relation: "flows-to", question: "Which learners still reach the downstream cohort view?",
    claim: "Only active learners now reach the cohort view.",
    procedure: "sources, processing steps and destinations",
  },
];

afterEach(async () => {
  await stopAll();
  await Promise.all(clones.splice(0).map((clone) => rm(clone, { recursive: true, force: true })));
});

describe.each(cases)("$kind diagram", (recorded) => {
  it("renders a question, an annotated after-state and checked code for the recorded PR", async () => {
    const { app, base, head } = await fixture(recorded);
    const prPath = `${repoPath}/pull-requests/${recorded.number}`;
    const started = await app.post(`${prPath}/build`, { headSha: head });
    expect(started.status).toBe(202);
    await vi.waitFor(async () =>
      expect((await app.get(`${prPath}/build/${started.body.id}`)).body.state).toBe("complete"));
    const response = await app.get(`${prPath}/explanation`);
    expect(response.status).toBe(200);
    expect(response.body.check).toMatchObject({
      passed: true,
      diagrams: [{
        blockIndex: 0,
        slides: [{
          kind: recorded.kind, question: recorded.question,
          nodes: [
            { change: "changed", values: { before: "small", after: "large" }, references: [source(recorded.path, base)], afterReferences: [source(recorded.path, head)], claimIds: ["outcome"] },
            { change: "changed" },
          ],
          edges: [{ kind: recorded.relation, change: "added", claimIds: ["outcome"] }],
        }],
      }],
    });
    const code = new URLSearchParams({ file: recorded.path, commit: head, startLine: "1", endLine: "1" });
    expect(await app.get(`${prPath}/code?${code}`)).toEqual({ status: 200, body: { text: recorded.after.trim() } });
  });
});

function source(file: string, commit: string) {
  return { file, commit, startLine: 1, endLine: 1 };
}

function graph(recorded: Case, commit: string) {
  const ids = { root: `${recorded.path}#Graph`, primary: `${recorded.path}#Source`, secondary: `${recorded.path}#Consumer` };
  const references = [source(recorded.path, commit)];
  const components: MapComponent[] = [
    { id: ids.root, name: "Learner graph", kind: recorded.kind, parentId: null, references },
    { id: ids.primary, name: recorded.kind === "infrastructure" ? "Cluster instance" : "Active learner filter", kind: recorded.kind, parentId: ids.root, references },
    { id: ids.secondary, name: "Cohort service", kind: "application-code", parentId: ids.root, references },
  ];
  return { ids, components, relations: [] };
}

function revision(input: BuildInput, recorded: Case): Revision {
  const { pullRequest: pr, revisionNumber } = input;
  const { ids } = graph(recorded, pr.baseSha);
  const references = [source(recorded.path, pr.headSha)];
  const relation: MapRelation = { sourceId: ids.primary, targetId: ids.secondary, kind: recorded.relation, references };
  return {
    number: revisionNumber, commit: pr.headSha, builder: { agent: "Fixture", model: "Recorded" },
    issue: { source: "pr-description", title: pr.title, body: pr.description },
    asked: pr.title,
    uncertainty: [], delivered: [], outOfScope: [],
    risks: recorded.kind === "data-flow" ? [{
      id: "unknown-graph-state", severity: "medium", challenged: false, references,
      text: "Learners with a missing active flag will disappear from downstream cohorts.",
      reviewLimit: "The result depends on which existing learner nodes lack an active flag.",
    }] : [],
    quiz: [],
    unappliedSuggestions: { count: 0, links: [] },
    blocks: [{
      kind: recorded.kind, title: pr.title, question: recorded.question,
      ...(recorded.kind === "infrastructure" ? { terraformPlan: { status: "not-attached" as const } } : {}),
      claims: [{ id: "outcome", text: recorded.claim, references }],
      diagrams: [{
        mapCommit: pr.baseSha, levelId: ids.root, question: recorded.question,
        componentIds: [ids.primary, ids.secondary],
        changes: [
          { kind: "update-component", componentId: ids.primary, values: { before: "small", after: "large" }, references },
          { kind: "add-relation", relation },
        ],
        claimIdsByElement: { [ids.primary]: ["outcome"], [relationId(relation)]: ["outcome"] },
      }],
    }],
  };
}

class SpecializedGitHub extends FakeGitHub implements MapGitHubGateway {
  private readonly pr: PullRequestDetail;

  constructor(private readonly recorded: Case, private readonly base: string, private readonly head: string) {
    const repositories = FakeGitHub.recorded();
    const pr = repositories[0]!.pullRequests.find(({ number }) => number === recorded.number)!;
    super(repositories);
    this.pr = { ...pr, headSha: head, baseSha: base, headBranch: "feature", description: recorded.claim };
  }

  async getBranchHead() { return ok(this.base); }

  async listMerges() { return ok([]); }

  override async getPullRequest(repository: string, number: number) {
    return repository === REPO && number === this.recorded.number
      ? ok(this.pr) : err({ kind: "not-found" as const });
  }

  override async getPullRequestCommits() { return ok([this.head]); }

  override async getChangedFiles() { return ok([{ path: this.recorded.path }]); }

  override async getFileAtCommit(_repository: string, path: string, commit: string) {
    if (path === this.recorded.path && commit === this.base) return ok(this.recorded.before);
    if (path === this.recorded.path && commit === this.head) return ok(this.recorded.after);
    return err({ kind: "not-found" as const });
  }
}

async function fixture(recorded: Case) {
  const clone = await mkdtemp(join(tmpdir(), "agentwatch-diagram-fixture-"));
  clones.push(clone);
  await git(clone, "init", "-b", "qa");
  await git(clone, "config", "user.email", "test@example.com");
  await git(clone, "config", "user.name", "agentWatch tests");
  await writeFile(join(clone, recorded.path), recorded.before);
  await git(clone, "add", recorded.path);
  await git(clone, "commit", "-m", "Record Base branch");
  const base = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "-c", "feature");
  await writeFile(join(clone, recorded.path), recorded.after);
  await git(clone, "commit", "-am", recorded.claim);
  const head = await git(clone, "rev-parse", "HEAD");

  const github = new SpecializedGitHub(recorded, base, head);
  const builder: BuilderGateway = {
    async buildMap(input) {
      const { components, relations } = graph(recorded, input.commit);
      return { components, relations };
    },
    async build(input) {
      expect(input.map?.commit).toBe(base);
      expect(input.procedure).toContain(recorded.procedure);
      return revision(input, recorded);
    },
  };
  const app = await startAgentWatch({ github, mapGitHub: github, builder });
  expect((await app.post("/api/watched-repos", { repo: REPO, baseBranch: "qa" })).status).toBe(201);
  expect((await app.put("/api/settings/builder", { command: ["fake-builder"], clonePaths: { [REPO]: clone } })).status).toBe(200);
  expect((await app.post(`${repoPath}/map`, {})).status).toBe(200);
  return { app, base, head };
}

async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec("git", args, { cwd });
  return stdout.trim();
}

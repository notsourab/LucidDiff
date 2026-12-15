import { execFile } from "node:child_process";
import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import type { PullRequestDetail } from "../src/server/domain/github.js";
import type { BuildInput, BuilderGateway } from "../src/server/gateways/builder.gateway.js";
import type { MapGitHubGateway } from "../src/server/gateways/map-github.gateway.js";
import { err, ok } from "../src/server/lib/result.js";
import { parseDiagramSpec } from "../src/server/domain/codebase-map.js";
import { relationId, type MapComponent, type MapMerge } from "../src/shared/codebase-map.js";
import type { Revision } from "../src/shared/explanation.js";
import { FakeGitHub } from "./support/fake-github.js";
import { startLucidDiff, stopAll } from "./support/harness.js";

const REPO = "acme/pathways";
const PATH = `/api/watched-repos/${REPO}`;
const MAP = `${PATH}/map`;
const PR = `${PATH}/pull-requests/101`;
const API_ID = "web.ts#Api";
const SEARCH_ID = "web.ts#search";
const LEGACY_ID = "web.ts#legacy";
const MODERN_ID = "web.ts#modern";
const WORKER_ID = "worker.ts#Worker";
const RUN_ID = "worker.ts#run";
const FILES = {
  "web.ts": "export function search() { return 10; }\nexport class Api {}\n",
  "infra.tf": "resource \"aws_lambda_function\" \"worker\" {}\n",
  "pipeline.sql": "SELECT id FROM learners;\n",
  "worker.ts": "export function run() { return 10; }\n",
};
const AFTER = "export function search() { return 25; }\nexport class Api {}\n";
const exec = promisify(execFile);
const directories: string[] = [];

afterEach(async () => {
  await stopAll();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

it("builds and Checks a nested Base branch map with stable component identity after restart", async () => {
  let buildCount = 0;
  let checkout: string | undefined;
  const { app, clone, base } = await fixture({
    async buildMap(input) {
      expect(input.procedure).toContain("previousMap");
      expect(input.baseBranch).toBe("qa");
      expect(await git(input.worktreePath, "rev-parse", "HEAD")).toBe(input.commit);
      expect(await readFile(join(input.worktreePath, "web.ts"), "utf8")).toBe(FILES["web.ts"]);
      checkout = input.worktreePath;
      buildCount += 1;
      const graph = mapGraph(input.commit);
      if (buildCount === 2) graph.components[0]!.name = "Alternate name";
      return graph;
    },
  });
  expect(await app.get(MAP)).toMatchObject({ status: 200, body: { map: null, baseBranch: "qa", headCommit: base } });
  const first = await app.post(MAP, {});
  expect(first).toMatchObject({ status: 200, body: {
    headCommit: base, mergesBehind: 0,
    map: {
      commit: base, components: expect.arrayContaining([
        { ...component(base, API_ID, "Web API", "application-code", null), openWikiUrl: "https://wiki.example.org/api" },
        component(base, SEARCH_ID, "Learner search", "application-code", API_ID),
        component(base, "infra.tf#Worker", "Worker deployment", "infrastructure", null),
        component(base, "pipeline.sql#Learners", "Learners", "data-flow", null),
      ]),
    },
  } });
  expect(checkout).toBeDefined();
  await expect(lstat(checkout!)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(join(clone, "web.ts"), "utf8")).toBe("uncommitted work\n");

  const restarted = await app.restart();
  expect(await restarted.get(MAP)).toEqual(first);
  const second = await restarted.post(MAP, {});
  expect(second).toEqual(first);
});

it("rejects missing components and bad source lines without replacing a Checked map", async () => {
  let count = 0;
  const { app } = await fixture({
    async buildMap(input) {
      const graph = mapGraph(input.commit);
      count += 1;
      if (count === 2) graph.relations[0]!.targetId = "missing.ts#missing";
      if (count === 3) graph.components[0]!.references[0]!.endLine = 900;
      return graph;
    },
  });
  const valid = await app.post(MAP, {});
  expect(valid.status).toBe(200);
  expect(await app.post(MAP, {})).toMatchObject({ status: 422, body: { error: { code: "map-check-failed", message: expect.stringContaining("missing component") } } });
  expect(await app.post(MAP, {})).toMatchObject({ status: 422, body: { error: { code: "map-check-failed", message: expect.stringContaining("Invalid source reference") } } });
  expect(await app.get(MAP)).toEqual(valid);
});

it("Checks a Revision's map component references and folds only the Checked merge into the map", async () => {
  let valid = false;
  const { app, github, head } = await fixture({
    async buildMap(input) { return mapGraph(input.commit); },
    async build(input) { return revision(input, valid ? SEARCH_ID : "missing.ts#missing"); },
  });
  expect((await app.post(MAP, {})).status).toBe(200);
  expect(await buildRevision(app, head)).toMatchObject({
    state: "failed", error: expect.stringContaining("a component absent from the Codebase map"),
  });
  github.merge();
  expect(await app.get(MAP)).toMatchObject({ status: 200, body: { mergesBehind: 1, headCommit: head } });

  valid = true;
  expect(await buildRevision(app, head)).toMatchObject({ state: "complete" });
  const folded = await app.get(MAP);
  expect(folded).toMatchObject({ status: 200, body: {
    mergesBehind: 0,
    map: {
      commit: head,
      recentChanges: { [SEARCH_ID]: [{ number: 101, headSha: head }] },
      components: expect.arrayContaining([component(head, SEARCH_ID, "Learner search", "application-code", API_ID)]),
    },
  } });
  expect(await app.get(MAP)).toEqual(folded);
});

it("derives before–after application slides at app and service levels from a single Checked map", async () => {
  const workerCall = { sourceId: SEARCH_ID, targetId: RUN_ID, kind: "calls" } as const;
  const actionOrder = [
    relationId({ ...workerCall, targetId: WORKER_ID }),
    relationId({ sourceId: SEARCH_ID, targetId: "infra.tf#Worker", kind: "depends-on" }),
  ];
  const { app, github, head, base } = await fixture({
    async buildMap(input) { return mapGraph(input.commit); },
    async build(input) {
      expect(input.map?.commit).toBe(input.pullRequest.baseSha);
      expect(input.procedure).toContain("lowest map level");
      const built = revision(input, SEARCH_ID);
      const block = built.blocks[0]!;
      delete block.diagram;
      block.claims.push({ id: "worker-change", text: "The worker accepts the enlarged page.", references: [source("worker.ts", head)] });
      block.diagrams = [
        { mapCommit: base, levelId: null, question: "Which services change?", componentIds: [API_ID, WORKER_ID],
          changes: [], claimIdsByElement: {} },
        { mapCommit: base, levelId: API_ID, question: "How does search build the page?",
          componentIds: [SEARCH_ID, LEGACY_ID, MODERN_ID, WORKER_ID, "infra.tf#Worker"],
          actionOrder,
          changes: [
            { kind: "update-component", componentId: SEARCH_ID, references: [source("web.ts", head)] },
            { kind: "remove-component", componentId: LEGACY_ID },
            { kind: "add-component", component: component(head, MODERN_ID, "Modern query", "application-code", API_ID) },
            { kind: "remove-relation", relation: workerCall },
            { kind: "add-relation", relation: { ...workerCall, label: "Batch query", references: [source("web.ts", head, 1, 2)] } },
          ],
          claimIdsByElement: { [SEARCH_ID]: ["change"], [LEGACY_ID]: ["change"], [MODERN_ID]: ["change"] } },
        { mapCommit: base, levelId: WORKER_ID, question: "What size page reaches the worker?",
          componentIds: [RUN_ID, API_ID],
          changes: [{ kind: "update-component", componentId: RUN_ID, references: [source("worker.ts", head)] }],
          claimIdsByElement: { [RUN_ID]: ["worker-change"] } },
      ];
      return built;
    },
  });
  expect((await app.post(MAP, {})).status).toBe(200);
  expect(await buildRevision(app, head)).toMatchObject({ state: "complete" });
  const response = await app.get(`${PR}/explanation`);
  expect(response.body.check.fileOverview).toBeUndefined();
  const slides = response.body.check.diagrams[0].slides;
  expect(slides).toHaveLength(3);
  expect(slides[0]).toMatchObject({
    levelId: null,
    nodes: [{ id: API_ID, change: "changed" }, { id: WORKER_ID, change: "changed" }],
  });
  expect(slides[1]).toMatchObject({ levelId: API_ID, actionOrder, nodes: [
    { id: SEARCH_ID, change: "changed", references: [source("web.ts", base)], afterReferences: [source("web.ts", head)], claimIds: ["change"] },
    { id: LEGACY_ID, change: "removed" },
    { id: MODERN_ID, change: "added" },
    { id: WORKER_ID, change: "changed" },
    { id: "infra.tf#Worker", change: "unchanged" },
  ], edges: expect.arrayContaining([{
    id: relationId({ ...workerCall, targetId: WORKER_ID }),
    label: "Batch query",
    beforeLabel: "calls",
    sourceId: SEARCH_ID,
    targetId: WORKER_ID,
    kind: "calls",
    change: "changed",
    claimIds: [],
    references: [source("web.ts", base, 2)],
    afterReferences: [source("web.ts", head, 1, 2)],
  }]) });
  expect(slides[2]).toMatchObject({ levelId: WORKER_ID, nodes: [{ id: RUN_ID, change: "changed" }, { id: API_ID, change: "changed" }] });
  const file = await app.get(`${PR}/explanation/file`);
  const opened = await app.post("/api/explanations/open", file.body);
  expect(opened.body.check.passed).toBe(true);
  expect(opened.body.check.diagrams[0].slides[1].actionOrder).toEqual(actionOrder);
  const branched = structuredClone(file.body);
  const spec = branched.revisions[0].blocks[0].diagrams[1];
  const branch = {
    decision: SEARCH_ID,
    paths: [
      { label: "Hit", steps: [], stop: "Return", claimId: "change" },
      { label: "Miss", steps: [MODERN_ID], stop: "Return page", claimId: "change" },
    ],
  };
  spec.branch = branch;
  spec.sequence = [
    { from: SEARCH_ID, to: MODERN_ID, label: "Request", claimId: "change" },
    { from: MODERN_ID, to: SEARCH_ID, label: "Return", claimId: "change" },
  ];
  spec.transitions = [
    { componentId: SEARCH_ID, from: "Waiting", to: "Ready", label: "Return", claimId: "change" },
  ];
  const reopened = await app.post("/api/explanations/open", branched);
  expect(reopened.body.check.diagrams[0].slides[1].branch).toEqual(branch);
  expect(reopened.body.check.diagrams[0].slides[1]).toMatchObject({
    sequence: spec.sequence, transitions: spec.transitions,
  });
  expect(parseDiagramSpec({ ...spec, sequence: spec.sequence.slice(1) })).toBeUndefined();
  expect(parseDiagramSpec({ ...spec, transitions: [{ ...spec.transitions[0], label: "" }] })).toBeUndefined();
  for (const [kind, replacement, problem] of [
    ["sequence", { to: LEGACY_ID }, "participant claim"],
    ["sequence", { claimId: "missing" }, "participant claim"],
    ["transitions", { componentId: LEGACY_ID }, "transition must cite"],
    ["transitions", { claimId: "missing" }, "transition must cite"],
  ] as const) {
    const invalid = structuredClone(branched);
    Object.assign(invalid.revisions[0].blocks[0].diagrams[1][kind][0], replacement);
    const checked = await app.post(`${PR}/explanation/check`, invalid);
    expect(checked.body).toMatchObject({
      passed: false, checks: [{ problems: expect.arrayContaining([expect.stringContaining(problem)]) }],
    });
  }
  const rejoin = { ...branch, join: WORKER_ID, paths: branch.paths.map(({ stop, ...path }) => path) };
  expect(parseDiagramSpec({ ...spec, branch: rejoin })?.branch).toEqual(rejoin);
  expect(parseDiagramSpec({ ...spec, branch: { ...branch, join: WORKER_ID } })).toBeUndefined();
  expect(parseDiagramSpec({ ...spec, branch: { ...branch, paths: [branch.paths[1], branch.paths[1]] } })).toBeUndefined();
  for (const [replacement, problem] of [
    [{ steps: [LEGACY_ID] }, "outside the after-state"],
    [{ claimId: "missing" }, "cite a claim"],
  ] as const) {
    const invalid = structuredClone(branched);
    Object.assign(invalid.revisions[0].blocks[0].diagrams[1].branch.paths[0], replacement);
    const checked = await app.post(`${PR}/explanation/check`, invalid);
    expect(checked.body).toMatchObject({
      passed: false, checks: [{ problems: expect.arrayContaining([expect.stringContaining(problem)]) }],
    });
  }
  for (const [invalidOrder, problem] of [
    [[relationId(workerCall)], "outside its slide"],
    [[actionOrder[0], actionOrder[0]], "repeats a relation"],
  ] as const) {
    const invalid = structuredClone(file.body);
    invalid.revisions[0].blocks[0].diagrams[1].actionOrder = invalidOrder;
    const checked = await app.post(`${PR}/explanation/check`, invalid);
    expect(checked).toMatchObject({
      status: 200,
      body: { passed: false, checks: [{ problems: expect.arrayContaining([expect.stringContaining(problem)]) }] },
    });
  }
  for (const path of [PR, `/api/explanations/open/${opened.body.importId}`]) {
    const code = (reference: ReturnType<typeof source>) => app.get(`${path}/code?${codeQuery(reference)}`);
    expect(await code(source("web.ts", base))).toMatchObject({ status: 200, body: { text: expect.stringContaining("10") } });
    expect(await code(source("web.ts", head))).toMatchObject({ status: 200, body: { text: expect.stringContaining("25") } });
    expect(await code(source("web.ts", base, 2))).toMatchObject({ status: 200, body: { text: "export class Api {}" } });
    expect(await code(source("web.ts", head, 1, 2))).toMatchObject({ status: 200, body: { text: AFTER.trimEnd() } });
    expect(await code(source("infra.tf", base))).toMatchObject({ status: 200, body: { text: FILES["infra.tf"].trimEnd() } });
    expect(await code(source("web.ts", base, 1, 2))).toMatchObject({ status: 404, body: { error: { code: "code-not-found" } } });
    expect(await code(source("pipeline.sql", base))).toMatchObject({ status: 404, body: { error: { code: "code-not-found" } } });
  }

  const invalidFile = file.body;
  invalidFile.revisions[0].blocks[0].claims[0].references[0].endLine = 90;
  const invalidImport = await app.post("/api/explanations/open", invalidFile);
  expect(invalidImport.body.check.passed).toBe(false);
  expect(await app.get(`/api/explanations/open/${invalidImport.body.importId}/code?${codeQuery(source("infra.tf", base))}`))
    .toMatchObject({ status: 404, body: { error: { code: "code-not-found" } } });
  github.merge();
  const folded = await app.get(MAP);
  expect(folded.body.map.components.some(({ id }: MapComponent) => id === LEGACY_ID)).toBe(false);
  expect(folded.body.map.components.some(({ id }: MapComponent) => id === MODERN_ID)).toBe(true);
  expect((await app.get(`${PR}/explanation`)).body.check.diagrams[0].slides).toEqual(slides);
});

async function buildRevision(app: Awaited<ReturnType<typeof startLucidDiff>>, sha: string) {
  const started = await app.post(`${PR}/build`, { headSha: sha });
  expect(started.status).toBe(202);
  let progress;
  await vi.waitFor(async () => {
    progress = (await app.get(`${PR}/build/${started.body.id}`)).body;
    expect(["complete", "failed"]).toContain(progress.state);
  });
  return progress;
}

function source(file: string, commit: string, startLine = 1, endLine = startLine) {
  return { file, commit, startLine, endLine };
}

function codeQuery({ file, commit, startLine, endLine }: ReturnType<typeof source>) {
  return new URLSearchParams({ file, commit, startLine: String(startLine), endLine: String(endLine) });
}

function component(commit: string, id: string, name: string, kind: MapComponent["kind"], parentId: string | null): MapComponent {
  return { id, name, kind, parentId, references: [source(id.split("#")[0]!, commit)] };
}

function mapGraph(commit: string) {
  return {
    components: [
      { ...component(commit, API_ID, "Web API", "application-code", null), openWikiUrl: "https://wiki.example.org/api" },
      component(commit, SEARCH_ID, "Learner search", "application-code", API_ID),
      component(commit, LEGACY_ID, "Legacy query", "application-code", API_ID),
      component(commit, WORKER_ID, "Worker", "application-code", null),
      component(commit, RUN_ID, "Worker runtime", "application-code", WORKER_ID),
      component(commit, "infra.tf#Worker", "Worker deployment", "infrastructure", null),
      component(commit, "pipeline.sql#Learners", "Learners", "data-flow", null),
    ],
    relations: [
      { sourceId: SEARCH_ID, targetId: "infra.tf#Worker", kind: "depends-on", references: [source("web.ts", commit)] },
      { sourceId: SEARCH_ID, targetId: RUN_ID, kind: "calls", references: [source("web.ts", commit, 2)] },
    ],
  };
}

function revision(input: BuildInput, componentId: string): Revision {
  const { pullRequest, revisionNumber } = input;
  return {
    number: revisionNumber, commit: pullRequest.headSha, builder: { agent: "Fake", model: "Fixture" },
    issue: { source: "pr-description", title: pullRequest.title, body: pullRequest.description },
    asked: "Show more learner searches on each page.",
    delivered: [], outOfScope: [], uncertainty: [], risks: [], quiz: [],
    blocks: [{
      kind: "application-code", title: "Learner search", question: "How many results fit on a page?",
      claims: [{ id: "change", text: "Search pages now include 25 results.", references: [source("web.ts", pullRequest.headSha)] }],
      diagram: { elements: [{ id: "search", label: "Learner search", componentId, claimIds: ["change"], change: "changed" }], relations: [] },
    }],
    unappliedSuggestions: { count: 0, links: [] },
  };
}

class MapFixtureGitHub extends FakeGitHub implements MapGitHubGateway {
  private readonly pr: PullRequestDetail;

  constructor(private readonly base: string, private readonly head: string) {
    const repositories = FakeGitHub.recorded();
    const pr = repositories[0]!.pullRequests.find(({ number }) => number === 101)!;
    super(repositories);
    this.pr = { ...pr, headSha: head, baseSha: base, headBranch: "search-page", description: "Return more results." };
  }

  merge() { this.pr.state = "merged"; this.pr.mergedAt = "2026-12-01T00:00:00Z"; }

  async getBranchHead() { return ok(this.pr.mergedAt ? this.head : this.base); }

  async listMerges(_repository: string, _branch: string, from: string) {
    return ok<MapMerge[]>(this.pr.mergedAt && from === this.base ? [{
      number: this.pr.number, title: this.pr.title, url: this.pr.url, headSha: this.head,
      commit: this.head, mergedAt: this.pr.mergedAt,
    }] : []);
  }

  override async getPullRequest(repository: string, number: number) {
    return repository === REPO && number === 101 ? ok(this.pr) : err({ kind: "not-found" as const });
  }

  override async getPullRequestCommits() { return ok([this.head]); }

  override async getChangedFiles() { return ok([{ path: "web.ts" }, { path: "worker.ts" }]); }

  override async getFileAtCommit(_repository: string, path: string, commit: string) {
    if (path === "web.ts" && commit === this.head) return ok(AFTER);
    const contents = [this.base, this.head].includes(commit) ? FILES[path as keyof typeof FILES] : undefined;
    return contents ? ok(contents) : err({ kind: "not-found" as const });
  }
}

async function fixture(overrides: Partial<BuilderGateway>) {
  const clone = await mkdtemp(join(tmpdir(), "luciddiff-map-fixture-"));
  directories.push(clone);
  await git(clone, "init", "-b", "qa");
  await git(clone, "config", "user.email", "test@example.com");
  await git(clone, "config", "user.name", "LucidDiff tests");
  await Promise.all(Object.entries(FILES).map(([file, contents]) => writeFile(join(clone, file), contents)));
  await git(clone, "add", ".");
  await git(clone, "commit", "-m", "Record Base branch");
  const base = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "-c", "search-page");
  await writeFile(join(clone, "web.ts"), AFTER);
  await git(clone, "commit", "-am", "Change learner search");
  const head = await git(clone, "rev-parse", "HEAD");
  await git(clone, "switch", "qa");
  await writeFile(join(clone, "web.ts"), "uncommitted work\n");

  const github = new MapFixtureGitHub(base, head);
  const builder: BuilderGateway = { async build() { throw new Error("No PR Build expected."); }, ...overrides };
  const app = await startLucidDiff({ github, mapGitHub: github, builder });
  expect((await app.post("/api/watched-repos", { repo: REPO, baseBranch: "qa" })).status).toBe(201);
  expect((await app.put("/api/settings/builder", { command: ["fake-builder"], clonePaths: { [REPO]: clone } })).status).toBe(200);
  return { app, github, clone, base, head };
}

async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec("git", args, { cwd });
  return stdout.trim();
}

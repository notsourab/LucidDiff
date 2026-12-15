import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import type { BuildInput, BuilderGateway } from "../src/server/gateways/builder.gateway.js";
import type { MapGitHubGateway } from "../src/server/gateways/map-github.gateway.js";
import type { PullRequestContextGateway } from "../src/server/gateways/pull-request-context.gateway.js";
import { ok } from "../src/server/lib/result.js";
import { relationId, type MapComponent, type MapMerge, type MapRelation } from "../src/shared/codebase-map.js";
import type { CodeReference, Revision } from "../src/shared/explanation.js";
import { FakeGitHub, type RecordedRepository } from "./support/fake-github.js";
import { startAgentWatch, stopAll, type ApiResponse, type TestAgentWatch } from "./support/harness.js";

const REPO = "acme/pathways";
const PATH = `/api/watched-repos/${REPO}`;
const SEARCH = "src/search.ts";
const COHORT = "src/cohort.ts";
const DB = "src/learner-store.ts";
const STACK = "infra/graph.tf";
const TEST = "test/search.test.ts";
const API = `${SEARCH}#SearchAPI`;
const ROUTE = `${SEARCH}#handleSearch`;
const CACHE = `${SEARCH}#responseCache`;
const QUERY = `${SEARCH}#findLearners`;
const FILTER = `${COHORT}#readCohort`;
const STORE = `${DB}#LearnerStore`;
const CLUSTER = `${STACK}#GraphDeployment`;
const INSTANCE = `${STACK}#graphInstance`;
const WORKER = `${STACK}#ingestionWorker`;

const baseFiles: Record<string, string> = {
  [SEARCH]: `import { loadLearners } from "./learner-store.js";

const responseCache = new Map();

export function handleSearch(request) {
  const key = request.query.text;
  if (responseCache.has(key)) return responseCache.get(key);
  const results = findLearners(request.query.text);
  responseCache.set(key, results);
  return results;
}

function findLearners(text) {
  return loadLearners().filter((learner) => learner.name.includes(text));
}
`,
  [DB]: `export function loadLearners() {
  return [{ name: "Zoe", cohort: "2026" }, { name: "Zoey", cohort: "2027" }];
}
`,
  [STACK]: `resource "aws_neptune_cluster_instance" "graph" {
  instance_class = "db.r6g.large"
  cluster_identifier = var.graph_cluster
}

module "ingestion_worker" {
  source = "./worker"
  graph_endpoint = aws_neptune_cluster_instance.graph.endpoint
}
`,
};

const searchFiles: Record<string, string> = {
  ...baseFiles,
  [SEARCH]: `import { loadLearners } from "./learner-store.js";
import { readCohort } from "./cohort.js";

const responseCache = new Map();

export function handleSearch(request) {
  const key = request.query.text;
  if (responseCache.has(key)) return responseCache.get(key);
  const cohort = readCohort(request.query);
  const results = findLearners(request.query.text, cohort);
  responseCache.set(key, results);
  return results;
}

function findLearners(text, cohort) {
  return loadLearners().filter((learner) =>
    learner.name.includes(text) && (!cohort || learner.cohort === cohort)
  );
}
`,
  [COHORT]: `export function readCohort(query) {
  return typeof query.cohort === "string" ? query.cohort.trim() : "";
}
`,
  [TEST]: `test("scopes a first uncached search to its cohort", () => {
  expect(handleSearch({ query: { text: "Zo", cohort: "2026" } }))
    .toEqual([{ name: "Zoe", cohort: "2026" }]);
});
`,
};

const infrastructureFiles = { ...baseFiles, [STACK]: baseFiles[STACK]!.replace("db.r6g.large", "db.r6g.xlarge") };
const git = promisify(execFile);

async function commit(clone: string, files: Record<string, string>, message: string) {
  for (const [file, content] of Object.entries(files)) {
    const path = join(clone, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  await git("git", ["add", "."], { cwd: clone });
  await git("git", ["commit", "-m", message], { cwd: clone });
  return (await git("git", ["rev-parse", "HEAD"], { cwd: clone })).stdout.trim();
}

function reference(file: string, commit: string, startLine: number, endLine = startLine): CodeReference {
  return { file, commit, startLine, endLine };
}

function architecture(commit: string, cohortEnabled = false) {
  const component = (id: string, name: string, parentId: string | null, references: CodeReference[],
    kind: MapComponent["kind"] = "application-code"): MapComponent => ({ id, name, parentId, kind, references });
  const searchSource = cohortEnabled ? reference(SEARCH, commit, 6, 13) : reference(SEARCH, commit, 5, 11);
  const querySource = cohortEnabled ? reference(SEARCH, commit, 15, 19) : reference(SEARCH, commit, 13, 15);

  return {
    components: [
      component(API, "Learner Search API", null, [searchSource]),
      component(ROUTE, "Search route", API, [searchSource]),
      component(CACHE, "Response cache", API, [reference(SEARCH, commit, cohortEnabled ? 4 : 3, cohortEnabled ? 11 : 9)]),
      component(QUERY, "Learner query", API, [querySource]),
      ...(cohortEnabled ? [component(FILTER, "Cohort reader", API, [reference(COHORT, commit, 1, 3)])] : []),
      component(STORE, "Learner store", null, [reference(DB, commit, 1, 3)], "data-flow"),
      component(CLUSTER, "Graph deployment", null, [reference(STACK, commit, 1, 9)], "infrastructure"),
      component(INSTANCE, "Graph instance", CLUSTER, [reference(STACK, commit, 1, 4)], "infrastructure"),
      component(WORKER, "Ingestion worker", CLUSTER, [reference(STACK, commit, 6, 9)], "infrastructure"),
    ],
    relations: [
      { sourceId: ROUTE, targetId: QUERY, kind: "calls", label: cohortEnabled ? "Searches by name and cohort" : "Searches by name",
        references: [reference(SEARCH, commit, cohortEnabled ? 10 : 8)] },
      { sourceId: ROUTE, targetId: CACHE, kind: "reads", label: "Reuses cached results",
        references: [reference(SEARCH, commit, cohortEnabled ? 7 : 6, cohortEnabled ? 8 : 7)] },
      ...(cohortEnabled ? [{ sourceId: ROUTE, targetId: FILTER, kind: "calls" as const, label: "Reads the requested cohort",
        references: [reference(SEARCH, commit, 9)] }] : []),
      { sourceId: QUERY, targetId: STORE, kind: "reads", label: "Reads learner records", references: [querySource] },
      { sourceId: WORKER, targetId: INSTANCE, kind: "depends-on", label: "Connects to graph endpoint", references: [reference(STACK, commit, 8)] },
    ] satisfies MapRelation[],
  };
}

function explanation(input: BuildInput): Revision {
  const { pullRequest: pr } = input;
  const result: Revision = {
    number: input.revisionNumber,
    commit: pr.headSha,
    builder: { agent: "Synthetic fixture", model: "Offline demo" },
    issue: { source: "pr-description", title: pr.title, body: pr.description },
    asked: pr.description,
    delivered: [], outOfScope: [], uncertainty: [], risks: [], blocks: [], quiz: [],
    unappliedSuggestions: { count: 0, links: [] },
  };

  if (pr.number === 104) {
    const refs = [reference(STACK, pr.headSha, 1, 4)];
    result.delivered.push({ id: "capacity", text: "The Terraform configuration raises the graph instance class from large to xlarge.", references: refs });
    result.uncertainty.push({ id: "actual-plan", text: "The PR has no Terraform plan output. The change window and actual replacement behaviour remain unknown.", references: refs });
    result.risks.push({
      id: "instance-replacement",
      text: "Ingestion could pause if the provider replaces the graph instance while the worker is still using it.",
      severity: "medium",
      challenged: false,
      reviewLimit: "The provider's decisions about replacement and the live rollout order require a Terraform plan.",
      references: refs,
    });
    result.blocks.push({
      kind: "infrastructure",
      title: "Graph instance capacity",
      question: "Which resource changes when this plan is applied?",
      terraformPlan: { status: "not-attached" },
      claims: [{ id: "instance-class", text: "The ingestion worker still uses the same graph endpoint reference. Reverting the instance class restores the configuration.", references: [reference(STACK, pr.headSha, 1, 9)] }],
      diagrams: [{
        mapCommit: pr.baseSha, levelId: CLUSTER,
        question: "Which resource changes when this plan is applied?",
        componentIds: [INSTANCE, WORKER],
        changes: [{ kind: "update-component", componentId: INSTANCE, values: { before: "db.r6g.large", after: "db.r6g.xlarge" }, references: refs }],
        claimIdsByElement: { [INSTANCE]: ["instance-class"] },
      }],
    });
    result.quiz.push(
      {
        id: "capacity-change", question: "Which setting changes the size of the graph database instance?",
        options: ["The cluster identifier", "The instance class", "The worker module source"],
        answer: 1,
        explanation: { id: "quiz-size", text: "The instance class increases from db.r6g.large to db.r6g.xlarge.",
          references: [reference(STACK, pr.baseSha, 2), reference(STACK, pr.headSha, 2)] },
      },
      {
        id: "endpoint", question: "How does the ingestion worker find the database?",
        options: ["It reads the instance endpoint", "It uses a fixed hostname", "It uses the cluster identifier as an address"],
        answer: 0,
        explanation: { id: "quiz-endpoint", text: "The worker receives the graph instance’s endpoint through the graph_endpoint input.",
          references: [reference(STACK, pr.headSha, 6, 9)] },
      },
      {
        id: "cluster", question: "What happens to the configured cluster when the instance size changes?",
        options: ["Terraform selects a cluster based on the new size", "The worker chooses a new cluster", "The instance still uses the graph_cluster variable"],
        answer: 2,
        explanation: { id: "quiz-cluster", text: "Both versions take the cluster identifier from the same variable. Only the size changes here.",
          references: [reference(STACK, pr.baseSha, 2, 3), reference(STACK, pr.headSha, 2, 3)] },
      },
      {
        id: "rollout", question: "What still needs checking before rollout?",
        options: ["Whether the worker uses the graph endpoint", "Whether resizing will interrupt ingestion", "Which instance class was requested"],
        answer: 1,
        explanation: { id: "quiz-rollout", text: "The worker depends on this instance. The configuration alone cannot establish whether the provider will replace it or how long it might be unavailable.",
          references: [reference(STACK, pr.headSha, 1, 9)] },
      },
    );
    return result;
  }

  const routeSource = reference(SEARCH, pr.headSha, 6, 12);
  const querySource = reference(SEARCH, pr.headSha, 15, 19);
  const cacheSource = reference(SEARCH, pr.headSha, 6, 8);
  const filterSource = reference(COHORT, pr.headSha, 1, 3);
  const readCohort: MapRelation = { sourceId: ROUTE, targetId: FILTER, kind: "calls", label: "Reads the requested cohort", references: [reference(SEARCH, pr.headSha, 9)] };
  const oldSearchCall = { sourceId: ROUTE, targetId: QUERY, kind: "calls" } as const;
  const newSearchCall = { ...oldSearchCall, label: "Searches by name and cohort", references: [reference(SEARCH, pr.headSha, 10)] };

  result.delivered.push({
    id: "delivery", text: "Learner search accepts an optional cohort. A fresh query matches names and keeps only learners in the requested cohort.",
    references: [routeSource, querySource, filterSource],
  });
  result.risks.push({
    id: "cache", severity: "high", challenged: false,
    text: "A search can return a different cohort's results. The response cache keys on the search text alone and returns cached results before reading the cohort.",
    references: [cacheSource],
  });
  result.blocks.push({
    kind: "application-code", title: "Cohort-aware search", question: "Where does the cohort enter the request path, and which step can skip it?",
    claims: [
      { id: "route", text: "The route reads the cohort and passes it to the learner query after a cache miss, then returns the results.", references: [routeSource, querySource] },
      { id: "filter", text: "The cohort reader trims a string value, falling back to unfiltered search for an empty value.", references: [filterSource] },
      { id: "query", text: "The learner query filters by cohort when one was supplied.", references: [querySource] },
      { id: "fill", text: "With an empty cache, searching for Zo in 2026 stores Zoe under Zo. A later hit returns without writing.",
        references: [reference(SEARCH, pr.headSha, 4, 12), querySource, reference(DB, pr.headSha, 1, 3)] },
      { id: "cache-context", text: "A cache hit returns before the cohort reader runs.", references: [cacheSource] },
      { id: "test", text: "The new test covers the first search for one cohort. It does not exercise two cohort requests sharing the cache.", references: [reference(TEST, pr.headSha, 1, 4)] },
    ],
    diagrams: [{
      mapCommit: pr.baseSha, levelId: API, question: "Where does the cohort enter the request path, and which step can skip it?",
      componentIds: [ROUTE, QUERY, FILTER, CACHE, STORE],
      sequence: [
        { from: ROUTE, to: CACHE, label: "“Zo” · 2026 — miss", claimId: "fill" },
        { from: ROUTE, to: FILTER, label: "Read cohort 2026", claimId: "filter" },
        { from: ROUTE, to: QUERY, label: "Search for “Zo” in 2026", claimId: "query" },
        { from: ROUTE, to: CACHE, label: "Store Zoe under “Zo”", claimId: "fill" },
        { from: ROUTE, to: CACHE, label: "“Zo” · 2027 — same key", claimId: "cache-context" },
        { from: CACHE, to: ROUTE, label: "Return Zoe before reading 2027", claimId: "fill" },
      ],
      transitions: [
        { componentId: CACHE, from: "Empty", to: "“Zo” → Zoe", label: "2026 · miss and store", claimId: "fill" },
        { componentId: CACHE, from: "“Zo” → Zoe", to: "“Zo” → Zoe", label: "2027 · hit", claimId: "fill" },
      ],
      branch: {
        decision: CACHE,
        paths: [
          { label: "Cache hit", steps: [], stop: "Return cached results", claimId: "cache-context" },
          { label: "Cache miss", steps: [FILTER, QUERY, STORE], stop: "Return fresh results", claimId: "route" },
        ],
      },
      actionOrder: [
        relationId({ sourceId: ROUTE, targetId: CACHE, kind: "reads" }),
        relationId(readCohort),
        relationId(newSearchCall),
        relationId({ sourceId: QUERY, targetId: STORE, kind: "reads" }),
      ],
      changes: [
        { kind: "update-component", componentId: ROUTE, values: { before: "Text only", after: "Text + optional cohort" }, references: [routeSource] },
        { kind: "update-component", componentId: QUERY, values: { before: "Match name", after: "Name + cohort, if set" }, references: [querySource] },
        { kind: "add-component", component: { id: FILTER, name: "Cohort reader", kind: "application-code", parentId: API, references: [filterSource] } },
        { kind: "add-relation", relation: readCohort },
        { kind: "remove-relation", relation: oldSearchCall },
        { kind: "add-relation", relation: newSearchCall },
      ],
      claimIdsByElement: { [ROUTE]: ["route"], [QUERY]: ["query"], [FILTER]: ["filter"], [CACHE]: ["cache-context", "route", "fill"],
        [relationId(readCohort)]: ["route"], [relationId(newSearchCall)]: ["route"] },
    }],
  });
  result.quiz.push(
    {
      id: "first-search", question: "With an empty cache, who matches a search for “Zo” in cohort 2026?",
      options: ["Both Zoe and Zoey", "Only Zoe", "Only Zoey"],
      answer: 1,
      explanation: { id: "quiz-first", text: "Both names contain “Zo”, but only Zoe belongs to cohort 2026.",
        references: [querySource, reference(DB, pr.headSha, 1, 3)] },
    },
    {
      id: "whitespace", question: "What does the cohort reader do with “ 2027 ”?",
      options: ["Rejects it", "Keeps the surrounding spaces", "Returns “2027”"],
      answer: 2,
      explanation: { id: "quiz-trim", text: "The reader trims leading and trailing spaces from string values.", references: [filterSource] },
    },
    {
      id: "no-cohort", question: "On a cache miss, what happens if the cohort is omitted?",
      options: ["The search matches names across cohorts", "Only learners without a cohort match", "The search returns an error"],
      answer: 0,
      explanation: { id: "quiz-optional", text: "An omitted cohort becomes an empty string, so only the name condition restricts results.",
        references: [filterSource, querySource] },
    },
    {
      id: "same-query", question: "Why might a second search for “Zo” return the first cohort’s results?",
      options: ["The reader always picks the first cohort", "The cache key ignores the cohort", "The query compares only the first two characters"],
      answer: 1,
      explanation: { id: "quiz-cache", text: "The key contains only the search text. A cache hit returns before the route reads the requested cohort.", references: [routeSource] },
    },
    {
      id: "regression", question: "Which additional test would expose the cache bug?",
      options: ["Repeat the same search in the same cohort", "Use a different name in each cohort", "Search the same name in two cohorts without clearing the cache"],
      answer: 2,
      explanation: { id: "quiz-test", text: "The existing test makes one request. Reusing the search text across cohorts exercises the cache hit that bypasses filtering.",
        references: [reference(TEST, pr.headSha, 1, 4), cacheSource] },
    },
  );
  return result;
}

function detail(base: string, head: string, branch: string, description: string, files: Record<string, string>): NonNullable<RecordedRepository["details"]>[string] {
  return {
    description, baseSha: base, headBranch: branch, commits: [head],
    changedFiles: { [head]: Object.keys(files).filter((path) => files[path] !== baseFiles[path]).map((path) => ({
      path, patch: `@@ -1 +1 @@\n-${baseFiles[path]?.split("\n")[0] ?? ""}\n+${files[path]?.split("\n")[0] ?? ""}`,
    })) },
    files: { [base]: baseFiles, [head]: files },
  };
}

async function setup(clone: string) {
  await git("git", ["init", "-b", "qa"], { cwd: clone });
  await git("git", ["config", "user.name", "LucidDiff demo"], { cwd: clone });
  await git("git", ["config", "user.email", "demo@example.invalid"], { cwd: clone });
  const base = await commit(clone, baseFiles, "Synthetic Base branch");
  await git("git", ["switch", "-c", "cohort"], { cwd: clone });
  const search = await commit(clone, searchFiles, "Filter learner search by cohort");
  await git("git", ["switch", "-c", "capacity", base], { cwd: clone });
  const infrastructure = await commit(clone, infrastructureFiles, "Raise graph instance size");

  const [repository] = FakeGitHub.recorded();
  if (!repository) throw new Error("Synthetic repository fixture is missing.");
  const requirePR = (number: number) => {
    const pr = repository.pullRequests.find((candidate) => candidate.number === number);
    if (!pr) throw new Error(`Synthetic PR #${number} is missing.`);
    return pr;
  };
  const searchPR = requirePR(101);
  const promotion = requirePR(103);
  const infrastructurePR = requirePR(104);
  searchPR.headSha = search;
  infrastructurePR.headSha = infrastructure;
  promotion.headSha = search;
  repository.details = {
    101: detail(base, search, "cohort", "Let Teammates scope learner search to a cohort while preserving ordinary name search.", searchFiles),
    103: detail(base, search, "qa", "Promote the Checked cohort search change from qa to main.", searchFiles),
    104: detail(base, infrastructure, "capacity", "Increase the graph database instance class to accommodate larger ingest batches.", infrastructureFiles),
  };

  const github = new FakeGitHub([repository]);
  let merged = false;
  const mapGitHub: MapGitHubGateway = {
    async getBranchHead() { return ok(merged ? search : base); },
    async listMerges(_repository, _branch, from) {
      return ok<MapMerge[]>(merged && from === base && searchPR.mergedAt
        ? [{ number: 101, title: searchPR.title, url: searchPR.url, headSha: search, commit: search, mergedAt: searchPR.mergedAt }] : []);
    },
  };
  const pullRequestContext: PullRequestContextGateway = {
    async listPromotions(_repository, query) { return ok(query.state === "open" ? [promotion] : []); },
    async listCarriedPullRequests(_repository, _branch, commits) {
      return ok(commits.has(search) ? [{ number: 101, title: searchPR.title, url: searchPR.url }] : []);
    },
    async listReviewThreads(_repository, number) {
      return ok(number === 101 ? [{
        isResolved: false, isOutdated: false,
        comments: [{ body: "Consider including the selected cohort in the key.\n\n```suggestion\nconst key = request.query.text + request.query.cohort;\n```", url: `${searchPR.url}#discussion_r1` }],
      }] : []);
    },
  };
  const builder: BuilderGateway = {
    async build(input) { return explanation(input); },
    async challenge() { return { refuted: false }; },
    async buildMap(input) { return architecture(input.commit, input.commit === search); },
  };
  const app = await startAgentWatch({ github, mapGitHub, pullRequestContext, builder, clientDir: resolve("dist/client") });
  ensure(await app.post("/api/watched-repos", { repo: REPO, baseBranch: "qa" }), 201);
  ensure(await app.put("/api/settings/builder", { preset: "custom", command: ["synthetic-demo-builder"], clonePaths: { [REPO]: clone } }), 200);
  ensure(await app.post(`${PATH}/map`, {}), 200);
  await Promise.all([seed(app, 101, search, base), seed(app, 104, infrastructure, base)]);

  // The carried PR is merged into qa, then available from the open promotion PR.
  searchPR.state = "merged";
  searchPR.mergedAt = new Date().toISOString();
  merged = true;
  const map = ensure(await app.get(`${PATH}/map`), 200);
  if (map.body.mergesBehind !== 0 || map.body.map.commit !== search) throw new Error("Synthetic search merge was not folded into the map.");
  if (process.argv.includes("--smoke")) ensure(await app.post(`${PATH}/map`, {}), 200);
  const carried = ensure(await app.get(`${PATH}/pull-requests/103/explanation`), 200);
  if (carried.body.promotion?.pullRequests[0]?.number !== 101) throw new Error("Synthetic promotion did not find the carried PR.");
  return app;
}

function ensure(response: ApiResponse, status: number): ApiResponse {
  if (response.status !== status) throw new Error(`Demo startup expected ${status}, got ${response.status}: ${JSON.stringify(response.body)}`);
  return response;
}

async function seed(app: TestAgentWatch, pr: number, headSha: string, base: string) {
  const path = `${PATH}/pull-requests/${pr}`;
  const estimate = ensure(await app.get(`${path}/build-estimate`), 200);
  if (estimate.body.headSha !== headSha) throw new Error(`Synthetic PR #${pr} estimate used the wrong head.`);
  const start = ensure(await app.post(`${path}/build`, { headSha }), 202);
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const progress = ensure(await app.get(`${path}/build/${start.body.id}`), 200);
    if (progress.body.state === "complete") {
      const view = ensure(await app.get(`${path}/explanation`), 200);
      if (!view.body.check?.passed || !view.body.check.diagrams?.length) throw new Error(`Synthetic PR #${pr} is missing a Checked slide.`);
      const slides = view.body.check.diagrams[0].slides;
      const slide = slides[0];
      if (pr === 101 && (!slide.branch || slide.sequence?.length !== 6 || slide.transitions?.length !== 2)) {
        throw new Error("The cache example is missing a diagram perspective.");
      }
      if (pr === 104 && (slides.length !== 1 || slide.branch || slide.sequence || slide.transitions)) {
        throw new Error("The deployment example should have a single view.");
      }
      const revision: Revision = view.body.explanation.revisions[0];
      if (pr === 101 && process.argv.includes("--landing-fixture")) {
        const fixture = {
          revision,
          check: view.body.check,
          files: { [base]: baseFiles, [headSha]: searchFiles },
        };
        const header = `// Generated by npm run demo -- --landing-fixture
import type { Revision, RevisionCheck } from "../shared/explanation.js";

export const fixture: {
  revision: Revision;
  check: RevisionCheck & { revision: number };
  files: Record<string, Record<string, string>>;
} = `;
        await writeFile("src/client/cache-review.ts", header + JSON.stringify(fixture, null, 2) + ";\n");
      }
      const quiz = view.body.explanation.revisions[0].quiz;
      if (quiz.length !== (pr === 101 ? 5 : 4)) throw new Error(`Incomplete Quiz for synthetic PR #${pr}.`);
      if (process.argv.includes("--smoke")) {
        for (const question of quiz) {
          for (const ref of question.explanation.references) {
            const code = ensure(await app.get(`${path}/code?${new URLSearchParams(ref)}`), 200);
            if (!code.body.text.trim()) throw new Error(`Missing Quiz evidence for ${question.id}.`);
          }
        }
      }
      return;
    }
    if (progress.body.state === "failed") throw new Error(`Synthetic PR #${pr} Build failed: ${progress.body.error}`);
    await setTimeout(125);
  }
  throw new Error(`Synthetic PR #${pr} Build timed out.`);
}

const clone = await mkdtemp(join(tmpdir(), "luciddiff-demo-"));
try {
  const app = await setup(clone);
  console.log(`Synthetic offline demo at ${app.url}/?demo`);
  console.log("Open #104 for the deployment slide and #103 for a promotion carrying #101. The learner-search slide is also in Merged.");
  if (!process.argv.includes("--smoke") && !process.argv.includes("--landing-fixture")) {
    console.log("Press Ctrl+C to stop.");
    await new Promise<void>((done) => {
      process.once("SIGINT", done);
      process.once("SIGTERM", done);
    });
  }
} finally {
  await stopAll();
  await rm(clone, { recursive: true, force: true });
}

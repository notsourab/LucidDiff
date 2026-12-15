import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ExplanationFile } from "../src/shared/explanation.js";
import sample from "./fixtures/explanations/learner-search.v1.json" with { type: "json" };
import { FakeGitHub } from "./support/fake-github.js";
import { startLucidDiff, stopAll } from "./support/harness.js";

const path = "/api/watched-repos/acme/pathways/pull-requests/101";

afterEach(stopAll);

async function startWithSample(document: unknown = sample, github = new FakeGitHub()) {
  const app = await startLucidDiff({ github });
  expect((await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" })).status).toBe(201);
  const directory = join(app.dataDir, "explanations", "acme", "pathways");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "101.json"), JSON.stringify(document));
  return app;
}

describe("Reading a PR's Explanation", () => {
  test("opens a matching verified copy offline without contacting GitHub", async () => {
    const github = new FakeGitHub();
    const app = await startWithSample(sample, github);
    const url = `${path}/explanation?cached=1`;
    expect((await app.get(url)).body).toBeNull();
    const live = await app.get(`${path}/explanation`);
    const restarted = await app.restart();
    github.goOffline();
    const lookup = vi.spyOn(github, "getPullRequest");
    expect((await restarted.get(url)).body).toMatchObject({
      explanation: sample, checks: live.body.checks, check: live.body.check,
      pullRequest: { headSha: live.body.pullRequest.headSha },
    });
    expect(lookup).not.toHaveBeenCalled();
    expect((await restarted.get(`${path}/explanation`)).status).toBe(502);
    const edited = structuredClone(sample);
    edited.revisions[0]!.delivered[0]!.text = "Unverified edit";
    await writeFile(join(app.dataDir, "explanations/acme/pathways/101.json"), JSON.stringify(edited));
    expect((await restarted.get(url)).body).toBeNull();
  });

  test("reuses verified revisions across restarts and checks only new or edited revisions", async () => {
    const github = new FakeGitHub();
    const files = vi.spyOn(github, "getChangedFiles");
    const citations = vi.spyOn(github, "getFileAtCommit");
    const app = await startWithSample(sample, github);
    const first = await app.get(`${path}/explanation`);
    expect(first.body.check.passed).toBe(true);
    expect(files).toHaveBeenCalledTimes(1);
    citations.mockClear();
    const restarted = await app.restart();
    expect((await restarted.get(`${path}/explanation`)).body.check).toEqual(first.body.check);
    expect(files).toHaveBeenCalledTimes(1);
    expect(citations).not.toHaveBeenCalled();

    const document = structuredClone(sample);
    const next = { ...structuredClone(document.revisions[0]!), number: 2 };
    document.revisions.push(next);
    const file = join(app.dataDir, "explanations/acme/pathways/101.json");
    await writeFile(file, JSON.stringify(document));
    expect((await restarted.get(`${path}/explanation`)).body.revision).toBe(2);
    expect(files).toHaveBeenCalledTimes(2);
    next.delivered[0]!.references[0]!.endLine = 99999;
    await writeFile(file, JSON.stringify(document));
    expect((await restarted.get(`${path}/explanation`)).body.revision).toBe(1);
    expect(files).toHaveBeenCalledTimes(3);
  });

  test("keeps checks after an append but drops revisions removed by a force push", async () => {
    const repositories = FakeGitHub.recorded();
    const github = new FakeGitHub(repositories);
    const pr = repositories[0]!.pullRequests.find(({ number }) => number === 101)!;
    const detail = repositories[0]!.details![101]!;
    const files = vi.spyOn(github, "getChangedFiles");
    const app = await startWithSample(sample, github);
    expect((await app.get(`${path}/explanation`)).body.revision).toBe(1);

    pr.headSha = "d".repeat(40);
    detail.commits.push(pr.headSha);
    expect((await app.get(`${path}/explanation`)).body).toMatchObject({ revision: 1, newerCommits: true });
    expect(files).toHaveBeenCalledTimes(1);

    pr.headSha = "e".repeat(40);
    detail.commits = [pr.headSha];
    expect((await app.get(`${path}/explanation`)).body).toMatchObject({
      revision: null, explanation: null, check: { passed: false },
    });
    expect((await app.get(`${path}/explanation?cached=1`)).body).toBeNull();
  });

  test("opens the numbered Revision with its Issue, provenance, Risks, Blocks, suggestions and Quiz", async () => {
    const app = await startWithSample();

    const response = await app.get(`${path}/explanation`);

    expect(response.status).toBe(200);
    expect(response.body.pullRequest).toMatchObject({ number: 101, headSha: sample.revisions[0]?.commit });
    expect(response.body.explanation).toEqual(sample);
    expect(response.body.coverage).toEqual({
      changedFiles: ["src/learners/search.ts", "test/learners/search.test.ts"],
      coveredFiles: ["src/learners/search.ts"],
      ratio: 0.5,
    });
  });

  test("shows every changed file on bounded Before and After slides when a Checked Revision has no diagram", async () => {
    const document = structuredClone(sample) as ExplanationFile;
    const revision = document.revisions[0]!;
    const [repository] = FakeGitHub.recorded();
    const detail = repository!.details![101]!;
    const base = detail.baseSha;
    const head = revision.commit;
    const previous = "src/learners/find.ts";
    const removed = "src/learners/obsolete.ts";
    const covered = "src/learners/search.ts";
    const added = "test/learners/search.test.ts";
    const unknown = ["README.md", "migration.cypher", "infra/graph.tf", "src/learners/schema.ts"];
    const beforeCitation = { file: previous, commit: base, startLine: 1, endLine: 1 };
    const removedCitation = { file: removed, commit: base, startLine: 1, endLine: 1 };
    detail.files[base]![previous] = "Old search\n";
    detail.files[base]![removed] = "Unused search\n";
    detail.changedFiles[head] = [
      { path: covered, previousPath: previous, stats: { additions: 2, deletions: 1 } },
      { path: added, status: "added" },
      { path: removed, status: "removed" },
      ...unknown.map((file) => ({ path: file })),
    ];
    revision.delivered[0]!.references.push(beforeCitation);
    revision.outOfScope.push({ id: "retired-search", text: "Removes the retired search module.", references: [removedCitation] });

    const app = await startWithSample(document, new FakeGitHub([repository!]));
    const response = await app.get(`${path}/explanation`);
    expect(response.status).toBe(200);
    const { check } = response.body;
    expect(check.passed).toBe(true);
    expect(check.diagrams).toBeUndefined();
    expect(check.fileOverview.map((slide: { nodes: unknown[] }) => slide.nodes.length)).toEqual([6, 1]);
    expect(check.fileOverview.map(({ fileOverview, edges }: { fileOverview: boolean; edges: unknown[] }) => ({ fileOverview, edges })))
      .toEqual([{ fileOverview: true, edges: [] }, { fileOverview: true, edges: [] }]);
    expect(check.fileOverview.flatMap(({ nodes }: { nodes: unknown[] }) => nodes)).toMatchObject([
      {
        id: covered, change: "changed", previousPath: previous, fileStats: { additions: 2, deletions: 1 },
        claimIds: expect.arrayContaining(["search-filter", "default-search"]),
        references: [beforeCitation],
        afterReferences: expect.arrayContaining([{ file: covered, commit: head, startLine: 1, endLine: 3 }]),
      },
      { id: added, change: "added", claimIds: [], references: [], afterReferences: [] },
      { id: removed, change: "removed", claimIds: ["retired-search"], references: [removedCitation], afterReferences: [] },
      ...unknown.map((id) => ({ id, change: "changed", claimIds: [], references: [], afterReferences: [] })),
    ]);
    expect(check.coverage).toMatchObject({ ratio: 2 / 7, coveredFiles: [covered, removed] });

    const opened = await app.post("/api/explanations/open", document);
    expect(opened.body.check.fileOverview).toEqual(check.fileOverview);
    for (const codePath of [path, `/api/explanations/open/${opened.body.importId}`]) {
      const before = new URLSearchParams({ file: previous, commit: base, startLine: "1", endLine: "1" });
      expect(await app.get(`${codePath}/code?${before}`)).toEqual({ status: 200, body: { text: "Old search" } });
      const after = new URLSearchParams({ file: covered, commit: head, startLine: "1", endLine: "3" });
      expect((await app.get(`${codePath}/code?${after}`)).status).toBe(200);
      after.set("file", added);
      expect((await app.get(`${codePath}/code?${after}`)).status).toBe(404);
    }
  });

  test("compares diagram-only edits and the mixed-purpose flag across non-adjacent Revisions", async () => {
    const first = sample.revisions[0]!;
    const version = (number: number, label: string) => ({
      ...first, number, mixedPurpose: number === 3,
      blocks: first.blocks.map((block) => ({
        ...block, diagram: { elements: [{ id: "query", label, change: "changed", claimIds: ["default-search"] }], relations: [] },
      })),
    });
    const app = await startWithSample({
      ...sample, revisions: [version(1, "All learners"), version(2, "Learners"), version(3, "Active learners")],
    });
    const view = await app.get(`${path}/explanation`);
    expect(view.body.check.fileOverview).toBeUndefined();
    expect(view.body.check.diagrams[0].slides[0].nodes[0]).toMatchObject({
      name: "Active learners", references: first.blocks[0]!.claims[0]!.references,
    });
    expect(await app.get(`${path}/revision-diff?from=1&to=3`)).toMatchObject({
      status: 200, body: {
        added: [{ section: "Purpose" }],
        changed: [{ before: { section: "Diagram", text: "All learners · changed" }, after: { text: "Active learners · changed" } }],
      },
    });
  });

  test("shows PR metadata with an empty Explanation when no local file exists", async () => {
    const app = await startLucidDiff();
    await app.post("/api/watched-repos", { repo: "acme/pathways" });

    expect(await app.get(`${path}/explanation`)).toMatchObject({
      status: 200,
      body: { pullRequest: { number: 101 }, explanation: null, coverage: null },
    });
  });

  test("loads only the code cited in a Risk, at its commit and inclusive line range", async () => {
    const app = await startWithSample();
    const query = new URLSearchParams({
      file: "src/learners/search.ts",
      commit: sample.revisions[0]!.commit,
      startLine: "2", endLine: "2",
    });

    expect(await app.get(`${path}/code?${query}`)).toEqual({
      status: 200,
      body: { text: "  if (cohort) return learners.filter((learner) => learner.cohort === cohort);" },
    });
    query.set("endLine", "4");
    expect(await app.get(`${path}/code?${query}`)).toMatchObject({
      status: 404, body: { error: { code: "code-not-found" } },
    });
  });

  test("reports an invalid Explanation file and an unavailable PR", async () => {
    const app = await startWithSample({ ...sample, schemaVersion: 42 });
    expect(await app.get(`${path}/explanation`)).toMatchObject({
      status: 500, body: { error: { code: "explanation-unreadable" } },
    });
    expect(await app.get(path.replace("/101", "/10000") + "/explanation")).toMatchObject({
      status: 404, body: { error: { code: "pr-not-found" } },
    });
  });
});

describe("Checking an Explanation", () => {
  test("checks each Revision and computes Coverage from passing Claims and GitHub's changed files", async () => {
    const app = await startWithSample();
    const check = await app.post(`${path}/explanation/check`, sample);

    expect(check.status).toBe(200);
    expect(check.body).toMatchObject({
      passed: true,
      checks: [{
        revision: 1,
        passed: true,
        coverage: { coveredFiles: ["src/learners/search.ts"], ratio: 0.5 },
        claims: expect.arrayContaining([{ id: "unknown-cohort-answer", passed: true, reasons: [] }]),
      }],
    });
  });

  test("reports a missing file, an invalid line range, and a foreign commit for the individual Claims", async () => {
    const app = await startWithSample();
    const document = structuredClone(sample);
    const revision = document.revisions[0]!;
    const delivered = revision.delivered[0]!.references[0]!;
    const uncertainty = revision.uncertainty[0]!.references[0]!;
    const risk = revision.risks[0]!.references[0]!;
    delivered.file = "src/learners/does-not-exist.ts";
    uncertainty.endLine = 80;
    risk.commit = "c".repeat(40);

    const check = await app.post(`${path}/explanation/check`, document);

    expect(check.status).toBe(200);
    expect(check.body.checks[0].fileOverview).toBeUndefined();
    expect(check.body).toMatchObject({
      passed: false,
      checks: [{
        passed: false,
        claims: expect.arrayContaining([
          { id: "search-filter", passed: false, reasons: [expect.stringContaining("does not exist")] },
          { id: "cohort-format", passed: false, reasons: [expect.stringContaining("Line range")] },
          { id: "unexpected-id", passed: false, reasons: [expect.stringContaining("not part of this PR")] },
          { id: "default-search", passed: true, reasons: [] },
        ]),
      }],
    });
  });

  test("rejects a tampered Revision commit and an Explanation addressed to a different PR", async () => {
    const document = structuredClone(sample);
    document.revisions[0]!.commit = "d".repeat(40);
    const app = await startWithSample(document);

    expect(await app.get(`${path}/explanation`)).toMatchObject({
      status: 200, body: {
        explanation: null, coverage: null,
        check: { passed: false, problems: [expect.stringContaining("is not part of this PR")] },
      },
    });
    expect(await app.post(`${path}/explanation/check`, { ...sample, pullRequest: 95 })).toMatchObject({
      status: 422, body: { error: { code: "explanation-pr-mismatch" } },
    });
  });

  test("counts a changed file only when at least one entire Claim passes, including Quiz answers", async () => {
    const app = await startWithSample();
    const document = structuredClone(sample);
    const revision = document.revisions[0]!;
    const answer = revision.quiz[0]!.explanation;
    answer.references = [{
      file: "test/learners/search.test.ts", commit: revision.commit, startLine: 2, endLine: 4,
    }];
    const check = await app.post(`${path}/explanation/check`, document);
    expect(check.body.checks[0].coverage.ratio).toBe(1);

    answer.references.push({
      file: "test/learners/search.test.ts", commit: revision.commit, startLine: 5, endLine: 6,
    });
    const failedQuiz = await app.post(`${path}/explanation/check`, document);
    expect(failedQuiz.body).toMatchObject({
      passed: false,
      checks: [{ coverage: { ratio: 0.5 }, claims: expect.arrayContaining([
        { id: "unknown-cohort-answer", passed: false, reasons: [expect.stringContaining("Line range")] },
      ]) }],
    });
  });

  test("accepts prior commit citations, and excludes later commits from an earlier Revision", async () => {
    const app = await startWithSample();
    const document = structuredClone(sample);
    const earlier = "a123456789012345678901234567890123456789";
    const revision = document.revisions[0]!;
    const reference = revision.delivered[0]!.references[0]!;
    reference.commit = earlier;

    expect(await app.post(`${path}/explanation/check`, document)).toMatchObject({
      body: { passed: true },
    });

    document.revisions.unshift({ ...structuredClone(revision), commit: earlier });
    revision.number = 2;
    expect(await app.post(`${path}/explanation/check`, document)).toMatchObject({
      body: { passed: false, checks: [
        { revision: 1, passed: false, coverage: { ratio: 1 } },
        { revision: 2, passed: true, coverage: { ratio: 0.5 } },
      ] },
    });
  });
});

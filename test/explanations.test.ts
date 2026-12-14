import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import sample from "./fixtures/explanations/learner-search.v1.json" with { type: "json" };
import { startAgentWatch, stopAll } from "./support/harness.js";

const path = "/api/watched-repos/acme/pathways/pull-requests/101";

afterEach(stopAll);

async function startWithSample(document: unknown = sample) {
  const app = await startAgentWatch();
  expect((await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" })).status).toBe(201);
  const directory = join(app.dataDir, "explanations", "acme", "pathways");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "101.json"), JSON.stringify(document));
  return app;
}

describe("Reading a PR's Explanation", () => {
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
    const app = await startAgentWatch();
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

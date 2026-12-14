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

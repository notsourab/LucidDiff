import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import sample from "./fixtures/explanations/learner-search.v1.json" with { type: "json" };
import { startAgentWatch, stopAll } from "./support/harness.js";

const pr = "/api/watched-repos/acme/pathways/pull-requests/101";

afterEach(stopAll);

it("serves a Quiz and its cited explanation without collecting Reviewer answers", async () => {
  const app = await openExplanation(sample);
  const explanation = await app.get(`${pr}/explanation`);
  const quiz = explanation.body.explanation.revisions[0].quiz;
  expect(explanation.status).toBe(200);
  expect(quiz[0]).toMatchObject({
    id: "unknown-cohort",
    answer: 1,
    explanation: { text: "The cohort filter keeps only exact matches." },
  });
  const query = new URLSearchParams(quiz[0].explanation.references[0]);
  expect(await app.get(`${pr}/code?${query}`)).toMatchObject({
    status: 200,
    body: { text: expect.stringContaining("learner.cohort === cohort") },
  });
  expect((await app.post(`${pr}/explanation`, { question: quiz[0].id, answer: 0 })).status).toBe(405);
  const restarted = await app.restart();
  expect(await restarted.get(`${pr}/explanation`)).toEqual(explanation);
});

it("opens an Explanation that has no Quiz questions", async () => {
  const document = structuredClone(sample);
  document.revisions[0]!.quiz = [];
  const app = await openExplanation(document);
  const response = await app.get(`${pr}/explanation`);
  expect(response).toMatchObject({
    status: 200,
    body: { explanation: { revisions: [{ quiz: [] }] } },
  });
});

async function openExplanation(document: unknown) {
  const app = await startAgentWatch();
  expect((await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" })).status).toBe(201);
  const directory = join(app.dataDir, "explanations", "acme", "pathways");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "101.json"), JSON.stringify(document));
  return app;
}

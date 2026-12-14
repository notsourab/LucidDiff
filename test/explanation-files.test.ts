import { afterEach, describe, expect, test } from "vitest";
import sample from "./fixtures/explanations/learner-search.v1.json" with { type: "json" };
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

const path = "/api/watched-repos/acme/pathways/pull-requests/101";
const openPath = "/api/explanations/open";

afterEach(stopAll);

function citationQuery() {
  const ref = sample.revisions[0]!.risks[0]!.references[0]!;
  return new URLSearchParams({
    file: ref.file, commit: ref.commit, startLine: String(ref.startLine), endLine: String(ref.endLine),
  });
}

describe("Opening and saving Explanation files", () => {
  test("opens without watching the repo and downloads all Revisions as one reference-only JSON file", async () => {
    const app = await startAgentWatch();
    const original = sample.revisions[0]!;
    const document = { ...sample, revisions: [original, { ...original, number: 2 }] };

    const opened = await app.post(openPath, document);

    expect(opened).toMatchObject({ status: 200, body: {
      explanation: document, check: { passed: true, revision: 2 }, outOfDate: false, warning: null,
    } });
    expect(await app.get(`${openPath}/${opened.body.importId}/code?${citationQuery()}`)).toMatchObject({
      status: 200, body: { text: expect.stringContaining("learners.filter") },
    });

    await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    const response = await fetch(app.url + path + "/explanation/file");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="acme-pathways-pr-101.json"');
    const content = await response.text();
    expect(JSON.parse(content)).toEqual(document);
    expect(content).not.toContain("learners.filter");
  });

  test("opens a failed file with marked Claims and preserves the local history", async () => {
    const app = await startAgentWatch();
    await app.post("/api/watched-repos", { repo: "acme/pathways" });
    await app.post(openPath, sample);
    const edited = structuredClone(sample);
    edited.revisions[0]!.delivered[0]!.references[0]!.endLine = 300;

    expect(await app.post(openPath, edited)).toMatchObject({ status: 200, body: {
      explanation: edited, warning: expect.stringContaining("failed its Check"),
      check: { passed: false, claims: expect.arrayContaining([
        { id: "search-filter", passed: false, reasons: [expect.stringContaining("Line range")] },
      ]) },
    } });
    expect(await app.get(`${path}/explanation/file`)).toEqual({ status: 200, body: sample });
  });

  test("keeps a successfully Checked but divergent imported history separate from the local file", async () => {
    const app = await startAgentWatch();
    await app.post("/api/watched-repos", { repo: "acme/pathways" });
    await app.post(openPath, sample);
    const later = structuredClone(sample);
    later.revisions[0]!.asked = "A separately built description of the request.";

    expect(await app.post(openPath, later)).toMatchObject({
      status: 200, body: { explanation: later, check: { passed: true }, warning: null },
    });
    expect(await app.get(`${path}/explanation/file`)).toEqual({ status: 200, body: sample });
  });

  test("normalizes the older schema and marks when the PR has newer commits", async () => {
    const repositories = FakeGitHub.recorded();
    const [repo] = repositories;
    const pr = repo!.pullRequests.find(({ number }) => number === 101)!;
    pr.headSha = "e".repeat(40);
    repo!.details![101]!.commits.push(pr.headSha);
    const app = await startAgentWatch({ github: new FakeGitHub(repositories) });
    const revision = sample.revisions[0]!;
    const { quiz: _quiz, risks, ...previousRevision } = revision;
    const older = {
      ...sample, schemaVersion: 0, revisions: [{
        ...previousRevision, risks: risks.map(({ challenged: _challenge, ...risk }) => risk),
      }],
    };

    const opened = await app.post(openPath, older);

    expect(opened).toMatchObject({ status: 200, body: {
      explanation: { schemaVersion: 1, revisions: [{ quiz: [], risks: [{ challenged: false }, { challenged: false }] }] },
      check: { passed: true }, outOfDate: true, warning: null,
    } });
  });

  test("opens an Explanation without GitHub access and withholds all code", async () => {
    const app = await startAgentWatch({ github: new FakeGitHub([]) });

    const opened = await app.post(openPath, sample);
    expect(opened).toMatchObject({ status: 200, body: {
      explanation: sample, pullRequest: null, check: null, outOfDate: null,
      warning: expect.stringMatching(/cannot see this PR/),
    } });
    expect(await app.get(`${openPath}/${opened.body.importId}/code?${citationQuery()}`)).toMatchObject({
      status: 404, body: { error: { code: "code-not-found" } },
    });
  });
});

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

  test("omits standalone code from Issue and PR snapshots while preserving the rest of each Revision", async () => {
    const app = await startAgentWatch();
    await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    const original = sample.revisions[0]!;
    const issueBody = [
      "Keep the `cohort` filter predictable.",
      "",
      "````ts",
      "linkedIssueCode();",
      "```",
      "moreIssueCode();",
      "````",
      "",
      "Read [the query design](https://example.com/design).",
      "",
      "    indentedIssueCode();",
      "",
      "<pre><code>htmlIssueCode();</code></pre>",
      "",
      "Existing behavior should remain available.",
    ].join("\r\n");
    const description = [
      "This updates learner search.",
      "",
      "> Reviewer context",
      ">",
      "> ~~~sql",
      "> quotedCode();",
      "> ~~~",
      ">",
      "> Preserve this review note.",
      "",
      "1. Check the caller.",
      "",
      "   ```ts",
      "   nestedListCode();",
      "   ```",
      "",
      "   The client keeps its existing behavior.",
      "",
      "See #72 for context.",
      "",
      "\ttabIndentedCode();",
      "",
      "The support notes are unchanged.",
      "",
      "```text",
      "unclosedCode();",
    ].join("\n");
    const document = {
      ...sample,
      revisions: [
        { ...original, issue: { ...original.issue, body: issueBody } },
        { ...original, number: 2, issue: { source: "pr-description", title: "Search improvements", body: description } },
      ],
    };
    expect(await app.post(openPath, document)).toMatchObject({ status: 200, body: { check: { passed: true } } });

    const downloaded = await app.get(`${path}/explanation/file`);
    expect(downloaded.status).toBe(200);
    const [issueRevision, prRevision] = downloaded.body.revisions;
    expect(issueRevision).toEqual({ ...document.revisions[0], issue: {
      ...document.revisions[0]?.issue, body: expect.stringContaining("[the query design](https://example.com/design)"),
    } });
    expect(prRevision).toEqual({ ...document.revisions[1], issue: {
      ...document.revisions[1]?.issue, body: expect.stringContaining("See #72 for context."),
    } });
    expect(issueRevision.issue.body).toContain("Keep the `cohort` filter predictable.");
    expect(issueRevision.issue.body).toContain("Existing behavior should remain available.");
    expect(prRevision.issue.body).toContain("> Preserve this review note.");
    expect(prRevision.issue.body).toContain("   The client keeps its existing behavior.");
    expect(JSON.stringify(downloaded.body)).not.toMatch(/(?:linkedIssue|moreIssue|indentedIssue|htmlIssue|quoted|nestedList|tabIndented|unclosed)Code/);

    const recipient = await startAgentWatch();
    expect(await recipient.post(openPath, downloaded.body)).toMatchObject({
      status: 200, body: { explanation: downloaded.body, check: { passed: true } },
    });
    expect(await app.get(`${path}/explanation`)).toMatchObject({ body: { explanation: document } });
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

  test("can reopen a downloaded history larger than a typical command body", async () => {
    const source = await startAgentWatch();
    await source.post("/api/watched-repos", { repo: "acme/pathways" });
    const document = structuredClone(sample);
    const revision = document.revisions[0]!;
    revision.issue.body = "Detailed requirements. ".repeat(50_000);
    expect(await source.post(openPath, document)).toMatchObject({ status: 200, body: { check: { passed: true } } });

    const downloaded = await fetch(source.url + path + "/explanation/file");
    const file = await downloaded.text();
    expect(file.length).toBeGreaterThan(1_000_000);
    const recipient = await startAgentWatch();
    const reopened = await recipient.post(openPath, JSON.parse(file));
    expect(reopened.status).toBe(200);
    expect(reopened.body.explanation).toEqual(document);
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

  test("opens the divergent session Revision when Refresh finds that it already explains the head", async () => {
    const app = await startAgentWatch();
    await app.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    const previous = "a123456789012345678901234567890123456789";
    const historical = structuredClone(sample);
    const previousRevision = historical.revisions[0]!;
    previousRevision.commit = previous;
    for (const claim of [
      ...previousRevision.delivered, ...previousRevision.uncertainty, ...previousRevision.risks,
      ...previousRevision.blocks.flatMap(({ claims }) => claims),
      ...previousRevision.quiz.map(({ explanation }) => explanation),
    ]) {
      for (const reference of claim.references) reference.commit = previous;
    }
    expect(await app.post(openPath, historical)).toMatchObject({ body: { check: { passed: true } } });
    const opened = await app.post(openPath, sample);

    const estimate = await app.get(`${path}/build-estimate`);
    expect(estimate).toMatchObject({
      status: 200, body: { skip: true, importId: opened.body.importId, revision: 1 },
    });
    expect(await app.post(`${path}/build`, { headSha: sample.revisions[0]!.commit })).toMatchObject({
      status: 200, body: { state: "skipped", importId: opened.body.importId, revision: 1 },
    });
    expect(await app.get(`${openPath}/${opened.body.importId}`)).toEqual(opened);
    expect(await app.get(`${path}/explanation/file`)).toEqual({ status: 200, body: historical });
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

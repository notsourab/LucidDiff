import { afterEach, describe, expect, test } from "vitest";
import { FakeGitHub } from "./support/fake-github.js";
import { startAgentWatch, stopAll } from "./support/harness.js";

afterEach(stopAll);

describe("when GitHub can't help", () => {
  test("a repo the GitHub login can't see is not watched", async () => {
    const agentWatch = await startAgentWatch();

    const response = await agentWatch.post("/api/watched-repos", { repo: "acme/secret", baseBranch: "main" });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("repo-not-found");
    expect((await agentWatch.get("/api/watched-repos")).body.watchedRepos).toEqual([]);
  });

  test("a repo is watched only once, however it is capitalised", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });

    const response = await agentWatch.post("/api/watched-repos", { repo: "Acme/Pathways", baseBranch: "main" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("already-watched");
  });

  test("the PR list explains that GitHub is unreachable, passing on what gh said", async () => {
    const github = new FakeGitHub();
    const agentWatch = await startAgentWatch({ github });
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    github.goOffline("gh: To get started with GitHub CLI, please run: gh auth login");

    const response = await agentWatch.get("/api/watched-repos/acme/pathways/pull-requests?state=open");

    expect(response.status).toBe(502);
    expect(response.body.error).toEqual({
      code: "github-unavailable",
      message: "gh: To get started with GitHub CLI, please run: gh auth login",
    });
  });

  test("the PRs of a repo that isn't watched are not listed", async () => {
    const agentWatch = await startAgentWatch();

    const response = await agentWatch.get("/api/watched-repos/acme/pathways/pull-requests?state=open");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("not-watched");
  });

  test("a repo that isn't in owner/name form is refused", async () => {
    const agentWatch = await startAgentWatch();

    const response = await agentWatch.post("/api/watched-repos", { repo: "https://github.com/acme/pathways" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("invalid-repo");
  });
});

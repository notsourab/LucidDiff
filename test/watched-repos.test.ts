import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { startAgentWatch, stopAll } from "./support/harness.js";

afterEach(stopAll);

describe("Watched repos", () => {
  test("a fresh agentWatch watches nothing yet", async () => {
    const agentWatch = await startAgentWatch();

    const response = await agentWatch.get("/api/watched-repos");

    expect(response.body).toEqual({ current: null, watchedRepos: [] });
  });

  test("holds several Watched repos, each with its Base branch, the first added being current", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    await agentWatch.post("/api/watched-repos", { repo: "acme/infra", baseBranch: "main" });

    const response = await agentWatch.get("/api/watched-repos");

    expect(response.body).toEqual({
      current: "acme/pathways",
      watchedRepos: [
        { repo: "acme/pathways", url: "https://github.com/acme/pathways", baseBranch: "qa" },
        { repo: "acme/infra", url: "https://github.com/acme/infra", baseBranch: "main" },
      ],
    });
  });

  test("switching to another Watched repo is remembered after a restart", async () => {
    const first = await startAgentWatch();
    await first.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    await first.post("/api/watched-repos", { repo: "acme/infra", baseBranch: "main" });
    await first.put("/api/current-repo", { repo: "acme/infra" });

    const restarted = await first.restart();
    const response = await restarted.get("/api/watched-repos");

    expect(response.body.current).toBe("acme/infra");
  });

  test("without a Base branch given, a Watched repo uses the repo's default branch", async () => {
    const agentWatch = await startAgentWatch();

    const response = await agentWatch.post("/api/watched-repos", { repo: "acme/pathways" });

    expect(response.status).toBe(201);
    expect(response.body.baseBranch).toBe("main");
  });

  test("changing a Watched repo's Base branch changes which PRs are listed", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "main" });

    await agentWatch.patch("/api/watched-repos/acme/pathways", { baseBranch: "qa" });

    const response = await agentWatch.get("/api/watched-repos/acme/pathways/pull-requests?state=open");
    expect(response.body.pullRequests.map((pr: { number: number }) => pr.number)).toEqual([104, 101]);
  });

  test("no longer watching the current repo makes the next Watched repo current", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });
    await agentWatch.post("/api/watched-repos", { repo: "acme/infra", baseBranch: "main" });

    const removal = await agentWatch.delete("/api/watched-repos/acme/pathways");

    expect(removal.status).toBe(204);
    const response = await agentWatch.get("/api/watched-repos");
    expect(response.body.current).toBe("acme/infra");
    expect(response.body.watchedRepos.map((r: { repo: string }) => r.repo)).toEqual(["acme/infra"]);
  });

  test("switching to a repo that isn't watched is refused and leaves the current repo as it was", async () => {
    const agentWatch = await startAgentWatch();
    await agentWatch.post("/api/watched-repos", { repo: "acme/pathways", baseBranch: "qa" });

    const response = await agentWatch.put("/api/current-repo", { repo: "acme/infra" });

    expect(response.status).toBe(404);
    expect((await agentWatch.get("/api/watched-repos")).body.current).toBe("acme/pathways");
  });

  test("a damaged settings file is reported by name rather than failing silently", async () => {
    const agentWatch = await startAgentWatch();
    await writeFile(join(agentWatch.dataDir, "settings.json"), "{ not json", "utf8");

    const response = await agentWatch.get("/api/watched-repos");

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("settings-unreadable");
    expect(response.body.error.message).toContain(join(agentWatch.dataDir, "settings.json"));
  });
});

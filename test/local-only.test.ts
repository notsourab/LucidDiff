import { afterEach, describe, expect, test } from "vitest";
import { startLucidDiff, stopAll } from "./support/harness.js";

afterEach(stopAll);

describe("LucidDiff answers only its own browser app", () => {
  test("a request addressed to another host name is refused, so a rebound DNS name can't reach the API", async () => {
    const lucidDiff = await startLucidDiff();

    const response = await lucidDiff.raw("GET", "/api/watched-repos", { host: "attacker.example:80" });

    expect(response.status).toBe(403);
  });

  test("a change sent as a plain form post from another site is refused", async () => {
    const lucidDiff = await startLucidDiff();

    const response = await lucidDiff.raw(
      "POST",
      "/api/watched-repos",
      { "content-type": "text/plain" },
      JSON.stringify({ repo: "acme/pathways" }),
    );

    expect(response.status).toBe(415);
    expect((await lucidDiff.get("/api/watched-repos")).body.watchedRepos).toEqual([]);
  });

  test("a change from a page on another origin is refused", async () => {
    const lucidDiff = await startLucidDiff();

    const response = await lucidDiff.raw(
      "PUT",
      "/api/current-repo",
      { "content-type": "application/json", origin: "https://attacker.example" },
      JSON.stringify({ repo: "acme/pathways" }),
    );

    expect(response.status).toBe(403);
  });

  test("files outside the browser app are never served", async () => {
    const lucidDiff = await startLucidDiff();

    const response = await lucidDiff.raw("GET", "/%2e%2e/%2e%2e/package.json", {});

    expect(response.text).not.toContain('"name"');
  });
});

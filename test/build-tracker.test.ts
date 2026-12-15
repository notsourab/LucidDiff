import { expect, test, vi } from "vitest";
import { BuildTracker } from "../src/client/build-tracker.js";

test.each(["complete", "failed"])("rebuild stays with its PR across navigation until %s", async (state) => {
  vi.useFakeTimers();
  try {
    const request = vi.fn()
      .mockResolvedValueOnce({ headSha: "head", skip: false })
      .mockResolvedValueOnce({ id: "job", state: "building" })
      .mockResolvedValueOnce({ state, revision: 2, error: "Check failed" });
    const tracker = new BuildTracker(request);
    const leave = tracker.subscribe(vi.fn());
    await tracker.run("/a", "full");
    expect(tracker.get("/a")).toMatchObject({ kind: "estimate", estimate: { fullRebuild: true } });
    const done = tracker.run("/a", "start");
    leave();
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.get("/b")).toBeUndefined();
    expect(tracker.get("/a")).toMatchObject({ kind: "busy", status: "Build · building…" });
    await tracker.run("/a", "start");
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(request).toHaveBeenCalledTimes(3);
    expect(request).toHaveBeenLastCalledWith("GET", "/a/build/job");
    const returned = tracker.get("/a")!;
    expect(returned).toMatchObject(state === "complete"
      ? { kind: "finished", result: { revision: 2 } }
      : { kind: "failed", error: "Check failed" });
    expect(tracker.dismiss("/a", returned)).toBe(true);
    expect(tracker.dismiss("/a", returned)).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

function tab() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

test("reload during start reconnects once by the reserved ID without posting another build", async () => {
  vi.useFakeTimers();
  try {
    const storage = tab();
    const start = vi.fn().mockResolvedValueOnce({ headSha: "head" }).mockReturnValueOnce(new Promise(() => {}));
    const before = new BuildTracker(start, storage);
    await before.run("/a", "full");
    void before.run("/a", "start");
    const id = start.mock.calls[1]![2].buildId;
    const get = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error("Not ready"), { code: "build-not-found" }))
      .mockResolvedValueOnce({ id, state: "checking" })
      .mockResolvedValueOnce({ id, state: "complete", revision: 3 });
    const after = new BuildTracker(get, storage);
    await after.resume("/b");
    expect(get).not.toHaveBeenCalled();
    const resumed = after.resume("/a");
    await after.resume("/a");
    await vi.advanceTimersByTimeAsync(1000);
    expect(after.get("/a")).toMatchObject({ kind: "busy", status: "Build · checking…" });
    await vi.advanceTimersByTimeAsync(1000);
    await resumed;
    expect(get.mock.calls).toEqual(Array(3).fill(["GET", "/a/build/" + id]));
    expect(after.get("/a")).toMatchObject({ kind: "finished", result: { revision: 3 } });
    after.dismiss("/a", after.get("/a")!);
    await new BuildTracker(get, storage).resume("/a");
    expect(get).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

test("shows the failure and stops reconnecting to the failed Build after reload", async () => {
  const storage = tab();
  const request = vi.fn()
    .mockResolvedValueOnce({ headSha: "head" })
    .mockResolvedValueOnce({ id: "job", state: "failed", error: "Invalid citation" });
  const tracker = new BuildTracker(request, storage);
  await tracker.run("/a", "refresh");
  await tracker.run("/a", "start");
  expect(tracker.get("/a")).toEqual({ kind: "failed", error: "Invalid citation" });
  await new BuildTracker(request, storage).resume("/a");
  expect(request).toHaveBeenCalledTimes(2);
});

test("reload uses the server's returned ID and clears expired builds", async () => {
  const storage = tab();
  const request = vi.fn()
    .mockResolvedValueOnce({ headSha: "head" })
    .mockResolvedValueOnce({ id: "existing", state: "complete", revision: 4 })
    .mockResolvedValueOnce({ id: "existing", state: "complete", revision: 4 })
    .mockRejectedValueOnce(Object.assign(new Error("Expired"), { code: "build-not-found" }));
  const before = new BuildTracker(request, storage);
  await before.run("/a", "full");
  await before.run("/a", "start");
  const after = new BuildTracker(request, storage);
  await after.resume("/a");
  expect(request).toHaveBeenLastCalledWith("GET", "/a/build/existing");
  expect(after.get("/a")).toMatchObject({ kind: "finished", result: { revision: 4 } });
  const expired = new BuildTracker(request, storage);
  await expired.resume("/a");
  expect(expired.get("/a")).toMatchObject({ kind: "failed", error: "Expired" });
  await new BuildTracker(request, storage).resume("/a");
  expect(request).toHaveBeenCalledTimes(4);
});

test("reload re-estimates a pending full rebuild and waits for confirmation", async () => {
  const storage = tab();
  const request = vi.fn().mockResolvedValueOnce({ headSha: "old" }).mockResolvedValueOnce({ headSha: "new" });
  await new BuildTracker(request, storage).run("/a", "full");
  const after = new BuildTracker(request, storage);
  await after.resume("/a");
  expect(after.get("/a")).toMatchObject({ kind: "estimate", estimate: { headSha: "new", fullRebuild: true } });
  expect(request.mock.calls).toEqual(Array(2).fill(["GET", "/a/build-estimate?full=true"]));
});

export type SessionRevision = { importId: string; revision: number };
export type Estimate = Partial<SessionRevision> & {
  mode: "full" | "incremental";
  fullRebuild: boolean;
  headSha: string;
  changedFiles: number;
  changedLines: number;
  estimatedTokens: number;
  skip: boolean;
};
type Progress = Partial<SessionRevision> & { id: string; state: string; error?: string };
type Task =
  | { kind: "busy"; status: string }
  | { kind: "estimate"; estimate: Estimate }
  | { kind: "failed"; error: string }
  | { kind: "finished"; result: Partial<SessionRevision>; skipped: boolean };

type Request = <T>(method: string, url: string, body?: unknown) => Promise<T>;

// Polling belongs to the PR, even while its reader is unmounted.
export class BuildTracker {
  private tasks = new Map<string, Task>();
  private listeners = new Set<() => void>();

  constructor(
    private request: Request,
    private storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  ) {}

  private remember(path: string, id?: string) {
    try {
      if (id) this.storage?.setItem("luciddiff:build:" + path, id);
      else this.storage?.removeItem("luciddiff:build:" + path);
    } catch { /* Storage may be disabled. Keep tracking in memory. */ }
  }

  async resume(path: string) {
    if (this.get(path)) return;
    let saved;
    try {
      saved = this.storage?.getItem("luciddiff:build:" + path);
    } catch { return; }
    if (!saved) return;
    if (saved === "full" || saved === "refresh") return this.run(path, saved);
    this.set(path, { kind: "busy", status: "Reconnecting to Build…" });
    try {
      // The original POST may still be validating the head after a reload.
      const starting = saved.startsWith("starting:");
      const id = starting ? saved.slice("starting:".length) : saved;
      for (let attempt = 0; ; attempt++) {
        try {
          const progress = await this.request<Progress>("GET", path + "/build/" + encodeURIComponent(id));
          return await this.follow(path, progress);
        } catch (error) {
          if (!starting || attempt >= 5 || !isMissing(error)) throw error;
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
    } catch (error) {
      this.failed(path, error);
    }
  }

  private failed(path: string, error: unknown) {
    if (isMissing(error)) this.remember(path);
    this.set(path, { kind: "failed", error: error instanceof Error ? error.message : String(error) });
  }

  private async follow(path: string, progress: Progress) {
    this.remember(path, progress.id);
    while (progress.state !== "complete" && progress.state !== "skipped") {
      if (progress.state === "failed") {
        this.remember(path);
        this.set(path, { kind: "failed", error: progress.error ?? "Build failed." });
        return;
      }
      this.set(path, { kind: "busy", status: "Build · " + progress.state + "…" });
      await new Promise(resolve => setTimeout(resolve, 1000));
      progress = await this.request<Progress>("GET", path + "/build/" + encodeURIComponent(progress.id));
    }
    this.set(path, { kind: "finished", result: progress, skipped: progress.state === "skipped" });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get(path: string) {
    return this.tasks.get(path);
  }

  private set(path: string, task?: Task) {
    if (task) this.tasks.set(path, task);
    else this.tasks.delete(path);
    for (const listener of this.listeners) listener();
  }

  dismiss(path: string, task: Task) {
    if (this.get(path) !== task || task.kind === "busy") return false;
    this.remember(path);
    this.set(path);
    return true;
  }

  async run(path: string, action: "refresh" | "full" | "start") {
    const current = this.get(path);
    if (current?.kind === "busy" || current?.kind === "finished") return;
    try {
      if (action !== "start") {
        this.set(path, { kind: "busy", status: "Estimating Build…" });
        this.remember(path, action);
        const fullRebuild = action === "full";
        const size = await this.request<Estimate>("GET", path + "/build-estimate" + (fullRebuild ? "?full=true" : ""));
        this.set(path, size.skip
          ? { kind: "finished", result: size, skipped: true }
          : { kind: "estimate", estimate: { ...size, fullRebuild } });
        return;
      }
      if (current?.kind !== "estimate") return;
      const { headSha, fullRebuild } = current.estimate;
      this.set(path, { kind: "busy", status: "Starting Build…" });
      const buildId = crypto.randomUUID();
      this.remember(path, "starting:" + buildId);
      const progress = await this.request<Progress>("POST", path + "/build", { headSha, fullRebuild, buildId });
      await this.follow(path, progress);
    } catch (error) {
      if (error instanceof Error && "status" in error && Number(error.status) < 500) this.remember(path);
      this.failed(path, error);
    }
  }
}

function isMissing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "build-not-found";
}

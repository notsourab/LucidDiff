import { createContext, useContext, useEffect, useSyncExternalStore, useState, type FormEvent } from "react";
import { call, type WatchedRepo } from "./api.ts";

import { BuildTracker, type SessionRevision } from "./build-tracker.ts";
export type { SessionRevision } from "./build-tracker.ts";

export const ReopenSession = createContext<(item: SessionRevision) => void>(() => {});
function tabStorage() {
  try { return window.sessionStorage; } catch { return undefined; }
}
const builds = new BuildTracker(call, tabStorage());

export function useBuild(path: string) {
  useEffect(() => { void builds.resume(path); }, [path]);
  return useSyncExternalStore(builds.subscribe, () => builds.get(path));
}

type Settings = {
  preset: "custom" | "claude-code" | "codex";
  model: string | null;
  challengeModel: string;
  command: string[];
  clonePaths: Record<string, string>;
};
const route = "/api/settings/builder";

export function Build({
  path,
  reload,
  notice,
}: {
  path: string;
  reload: (message: string, revision?: number) => void;
  notice: string;
}) {
  const reopen = useContext(ReopenSession);
  const task = useBuild(path);
  useEffect(() => {
    if (task?.kind !== "finished" || !builds.dismiss(path, task)) return;
    const { importId, revision } = task.result;
    if (importId && revision) reopen({ importId, revision });
    else reload(task.skipped ? "Already explained at this commit." : "Build complete.", revision);
  }, [task, path, reload, reopen]);
  const busy = task?.kind === "busy" || task?.kind === "finished";
  const status = task?.kind === "busy" ? task.status : task ? "" : notice;
  const error = task?.kind === "failed" ? task.error : "";
  const estimate = task?.kind === "estimate" ? task.estimate : undefined;
  return (
    <div className="build">
      <button className="primary" disabled={busy} onClick={() => builds.run(path, "refresh")}>
        Refresh
      </button>
      <button disabled={busy} onClick={() => builds.run(path, "full")}>
        Full rebuild
      </button>
      <span role="status">{status}</span>
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
      {estimate && (
        <>
          <span>
            {estimate.mode === "incremental" ? "Incremental" : "Full"} Build · about{" "}
            {estimate.estimatedTokens.toLocaleString()} tokens · {estimate.changedFiles}{" "}
            {estimate.changedFiles === 1 ? "file" : "files"} · {estimate.changedLines} changed{" "}
            {estimate.changedLines === 1 ? "line" : "lines"}
          </span>
          <button onClick={() => builds.run(path, "start")}>Start Build</button>
          <button onClick={() => task && builds.dismiss(path, task)}>Cancel</button>
        </>
      )}
    </div>
  );
}

export function BuilderSettings({ repos }: { repos: WatchedRepo[] }) {
  const [settings, edit] = useState<Settings>();
  const [command, setCommand] = useState("");
  const [status, update] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    call<Settings>("GET", route).then(
      (s) => {
        edit(s);
        setCommand(s.command.join("\n"));
      },
      (e) => fail(e.message),
    );
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    fail("");
    update("Saving…");
    if (!settings) return;
    try {
      const clonePaths = Object.fromEntries(Object.entries(settings.clonePaths).filter(([, path]) => path));
      await call("PUT", route, {
        ...settings,
        command: settings.preset === "custom" && command.trim() ? command.trim().split("\n") : [],
        clonePaths,
      });
      update("Builder saved.");
    } catch (e) {
      update("");
      fail(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <section>
      <h3>Builder</h3>
      {settings && (
        <form className="builder" onSubmit={save} onChange={() => update("")}>
          <label>
            Build with
            <select
              value={settings.preset}
              onChange={(event) => {
                const preset = event.target.value;
                if (preset === "custom" || preset === "codex" || preset === "claude-code")
                  edit({
                    ...settings,
                    preset,
                    model: null,
                    challengeModel: preset === "codex" ? "gpt-6-luna" : "sonnet",
                  });
              }}
            >
              <option value="custom">Custom command</option>
              <option value="claude-code">Claude Code</option>
              <option value="codex">Codex</option>
            </select>
          </label>
          {settings.preset === "custom" ? (
            <>
              {" "}
              <label>
                Trusted executable and arguments, one per line
                <textarea
                  rows={3}
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="/absolute/path/to/builder"
                />
              </label>
              <small>
                Only use a command you trust. It runs under your account with access to the temporary checkout.
              </small>
            </>
          ) : (
            <>
              <label>
                Build model (optional)
                <input
                  value={settings.model ?? ""}
                  placeholder="Use the CLI default"
                  onChange={(e) => edit({ ...settings, model: e.target.value || null })}
                />
              </label>
              <small>Uses your existing CLI login. Builds and Challenges use your provider allowance.</small>
            </>
          )}
          <label>
            Challenge model
            <input
              required
              value={settings.challengeModel}
              onChange={(event) => edit({ ...settings, challengeModel: event.target.value })}
            />
          </label>
          {repos.map(({ repo }) => (
            <label key={repo}>
              Local clone of {repo} (optional)
              <input
                placeholder="Leave blank for a shallow clone"
                value={settings.clonePaths[repo.toLowerCase()] ?? ""}
                onChange={(e) =>
                  edit({ ...settings, clonePaths: { ...settings.clonePaths, [repo.toLowerCase()]: e.target.value } })
                }
              />
            </label>
          ))}
          <div>
            <button type="submit" className="primary">
              Save builder
            </button>{" "}
            <span role="status">{status}</span>
          </div>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

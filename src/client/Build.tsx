import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { call, type WatchedRepo } from "./api.ts";

export type SessionRevision = { importId: string; revision: number };
export const ReopenSession = createContext<(item: SessionRevision) => void>(() => {});
type Estimate = Partial<SessionRevision> & {
  mode: "full" | "incremental";
  fullRebuild: boolean;
  headSha: string;
  changedFiles: number;
  changedLines: number;
  estimatedTokens: number;
  skip: boolean;
};
type Progress = Partial<SessionRevision> & { id: string; state: string; error?: string };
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
  function finished({ importId, revision }: Partial<SessionRevision>, skipped: boolean) {
    if (importId && revision) reopen({ importId, revision });
    else reload(skipped ? "Already explained at this commit." : "Build complete.", revision);
  }
  const [estimate, setEstimate] = useState<Estimate>();
  const [status, update] = useState(notice);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function refresh(start: boolean, fullRebuild = false) {
    lock(true);
    fail("");
    update(start ? "Starting Build…" : "Estimating Build…");
    setEstimate(undefined);
    try {
      if (!start || !estimate) {
        const size = await call<Estimate>("GET", path + "/build-estimate" + (fullRebuild ? "?full=true" : ""));
        if (!size.skip) setEstimate({ ...size, fullRebuild });
        update(size.skip ? "Already explained at this commit." : "");
        if (size.skip) finished(size, true);
        return;
      }
      let progress = await call<Progress>("POST", path + "/build", {
        headSha: estimate.headSha,
        fullRebuild: estimate.fullRebuild,
      });
      while (mounted.current) {
        if (progress.state === "failed") throw new Error(progress.error ?? "Build failed.");
        if (["complete", "skipped"].includes(progress.state)) {
          update(progress.state === "complete" ? "Build complete." : "Already explained at this commit.");
          finished(progress, progress.state === "skipped");
          break;
        }
        update("Build · " + progress.state + "…");
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (!mounted.current) break;
        progress = await call<Progress>("GET", path + "/build/" + progress.id);
      }
    } catch (e) {
      update("");
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="build">
      <button className="primary" disabled={busy} onClick={() => refresh(false)}>
        Refresh
      </button>
      <button disabled={busy} onClick={() => refresh(false, true)}>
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
          <button onClick={() => refresh(true)}>Start Build</button>
          <button onClick={() => setEstimate(undefined)}>Cancel</button>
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

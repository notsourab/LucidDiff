import { ThemePicker } from "./ThemePicker.js";
import { OpenFile } from "./OpenFile.tsx";
import { CodebaseMapView } from "./CodebaseMapView.tsx";
import { BuilderSettings, ReopenSession, type SessionRevision } from "./Build.tsx";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Reader } from "./Reader.tsx";
import {
  api,
  ApiFailure,
  type PullRequest,
  type PullRequestState,
  type WatchedRepo,
  type WatchedRepos,
} from "./api.ts";

type Load<T> = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "loaded"; value: T };

const demo = new URLSearchParams(location.search).has("demo");
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function App() {
  const [repos, setRepos] = useState<Load<WatchedRepos>>({ kind: "loading" });
  const [session, reopen] = useState<SessionRevision | null>(null);
  const [importGeneration, imported] = useState(0);
  const [map, showMap] = useState(false);
  const [linked, link] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRepos({ kind: "loaded", value: await api.watchedRepos() });
    } catch (error) {
      setRepos({ kind: "failed", message: message(error) });
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (repos.kind === "loading") return <Shell>Loading…</Shell>;
  if (repos.kind === "failed")
    return (
      <Shell>
        <p role="alert" className="error">
          {repos.message}
        </p>
      </Shell>
    );

  const { current, watchedRepos } = repos.value;
  const settingsOpen = showSettings || current === null;

  return (
    <Shell
      header={
        <>
          {watchedRepos.length > 0 && (
            <label className="repo-switcher">
              <span className="visually-hidden">Watched repo</span>
              <select
                value={current ?? ""}
                onChange={async (event) => {
                  link(null);
                  setSwitchError(null);
                  try {
                    await api.select(event.target.value);
                  } catch (error) {
                    setSwitchError(message(error));
                  }
                  await reload();
                }}
              >
                {watchedRepos.map((r) => (
                  <option key={r.repo} value={r.repo}>
                    {r.repo}
                  </option>
                ))}
              </select>
            </label>
          )}
          <OpenFile
            session={session}
            onClose={(changed) => {
              reopen(null);
              if (changed) imported((n) => n + 1);
            }}
          />
          {current && (
            <button
              aria-pressed={map && !showSettings}
              onClick={() => {
                link(null);
                setShowSettings(false);
                showMap(!map || showSettings);
              }}
            >
              {map && !showSettings ? "Pull requests" : "Codebase map"}
            </button>
          )}
          {current !== null && (
            <button
              type="button"
              className="quiet"
              aria-pressed={showSettings}
              onClick={() => setShowSettings((s) => !s)}
            >
              Settings
            </button>
          )}
        </>
      }
    >
      {switchError && (
        <p role="alert" className="error">
          {switchError}
        </p>
      )}
      {settingsOpen ? (
        <Settings
          repos={repos.value}
          onChange={reload}
          onDone={current === null ? undefined : () => setShowSettings(false)}
        />
      ) : map ? (
        <CodebaseMapView
          repo={current}
          onOpenPullRequest={(number) => {
            link(number);
            showMap(false);
          }}
        />
      ) : (
        <ReopenSession.Provider value={reopen}>
          <PullRequests
            initial={linked}
            key={current + ":" + importGeneration}
            repo={current}
            baseBranch={watchedRepos.find((r) => r.repo === current)?.baseBranch ?? ""}
          />
        </ReopenSession.Provider>
      )}
    </Shell>
  );
}

function Shell({ header, children }: { header?: ReactNode; children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  return (
    <>
      <header className="top">
        <h1>
          <span className="wordmark">Lucid<span>Diff</span></span>
          {demo && <span className="demo-badge">Offline demo</span>}
        </h1>
        {header && (
          <button
            className="workspace-menu"
            aria-expanded={menu}
            aria-controls="workspace-actions"
            onClick={() => setMenu(!menu)}
          >
            Workspace {menu ? "−" : "+"}
          </button>
        )}
        <div className="top-actions" id="workspace-actions" data-open={menu}>
          {header}
          <ThemePicker />
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}

const TABS: { state: PullRequestState; label: string }[] = [
  { state: "open", label: "Open" },
  { state: "merged", label: "Merged" },
];

function PullRequests({ repo, baseBranch, initial }: { repo: string; baseBranch: string; initial: number | null }) {
  const saved = !initial && history.state?.reader?.repo === repo ? history.state.reader : null;
  const [state, setState] = useState<PullRequestState>(initial || saved?.state === "merged" ? "merged" : "open");
  const [list, setList] = useState<Load<PullRequest[]>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    setList({ kind: "loading" });
    api.pullRequests(repo, state).then(
      (result) => !cancelled && setList({ kind: "loaded", value: result.pullRequests }),
      (error: unknown) => !cancelled && setList({ kind: "failed", message: message(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, [repo, state]);

  const [selected, select] = useState<number | null>(initial ?? saved?.selected ?? (demo && state === "open" ? 104 : null));
  useEffect(() => {
    history.replaceState({ ...history.state, reader: { repo, state, selected } }, "");
  }, [repo, state, selected]);
  const [focus, setFocus] = useState(false);
  const [query, search] = useState("");
  const [explanationFilter, setExplanationFilter] = useState("all");
  const items = list.kind === "loaded" ? list.value : [];
  const term = query.trim().toLowerCase();
  const visible = items.filter((pr) => {
    if (!`#${pr.number} ${pr.title} ${pr.author}`.toLowerCase().includes(term)) return false;
    if (explanationFilter === "all") return true;
    if (pr.promotion) return false;
    const { revision, newerCommits } = pr.explanation;
    switch (explanationFilter) {
      case "has": return !!revision;
      case "current": return !!revision && !newerCommits;
      case "stale": return !!revision && !!newerCommits;
      case "missing": return !revision;
      default: return false;
    }
  });
  const active = items.find((pr) => pr.number === selected);
  return (
    <div className={active ? "workspace reading" : "workspace"} data-focus={!!active && focus}>
      <aside id="pr-list" aria-label="Pull requests">
        <div className="list-heading">
          <h2>Pull requests</h2>
          <code>into {baseBranch}</code>
        </div>
        <div role="group" aria-label="PR status" className="tabs">
          {TABS.map((tab) => (
            <button
              key={tab.state}
              aria-pressed={state === tab.state}
              onClick={() => {
                if (state !== tab.state) {
                  setState(tab.state);
                  select(null);
                  search("");
                  setList({ kind: "loading" });
                }
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search pull requests"
          placeholder="Search title, number or author"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          className="explanation-filter"
          aria-label="Filter by explanation status"
          value={explanationFilter}
          onChange={(event) => setExplanationFilter(event.target.value)}
        >
          <option value="all">All PRs</option>
          <option value="has">Has explanation</option>
          <option value="current">Up to date</option>
          <option value="stale">Needs update</option>
          <option value="missing">No explanation</option>
        </select>
        {list.kind === "loading" && <p role="status">Loading PRs…</p>}
        {list.kind === "failed" && (
          <p role="alert" className="error">
            {list.message}
          </p>
        )}
        {list.kind === "loaded" && !visible.length && (
          <p className="muted" role="status">
            {term || explanationFilter !== "all" ? "No matching PRs." : "No pull requests here."}
          </p>
        )}
        <ul className="prs">
          {visible.map((pr) => (
            <li key={pr.number}>
              <button
                className="pr"
                aria-current={active === pr}
                onClick={() => {
                  select(pr.number);
                  window.scrollTo(0, 0);
                }}
              >
                <span className="meta pr-heading">
                  <span><b>#{pr.number}</b> by {pr.author}</span>
                  {!!pr.explanation.revision && (
                    <svg
                      className="pr-explanation"
                      data-stale={pr.explanation.newerCommits}
                      width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                      strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" role="img"
                    >
                      <title>
                        {pr.explanation.newerCommits ? "Explanation needs update" : "Explanation up to date"}
                        {` · Revision ${pr.explanation.revision}`}
                      </title>
                      <path d="M4 2h8l4 4v12H4z M12 2v4h4" />
                      <path d={pr.explanation.newerCommits ? "M10 9v3 M10 15h.01" : "M7 12l2 2 4-5"} />
                    </svg>
                  )}
                </span>
                <strong>{pr.title}</strong>
                {pr.mixedPurpose && <small className="stale">Mixed purpose</small>}
                {pr.promotion ? (
                  <small>Promotion</small>
                ) : !pr.explanation.revision ? (
                  <span className="visually-hidden">Not yet explained</span>
                ) : (
                  pr.explanation.newerCommits && <small className="stale">Newer commits available</small>
                )}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {active ? (
        <article key={active.number}>
          <div className="reading-bar">
            <button className="mobile-back" onClick={() => select(null)}>
              ← Pull requests
            </button>
            <button
              className="focus-toggle"
              aria-expanded={!focus}
              aria-controls="pr-list"
              onClick={() => setFocus(!focus)}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <rect x="2" y="3" width="16" height="14" rx="2" />
                <path d="M8 3v14" />
              </svg>
              {focus ? "Show PR list" : "Hide PR list"}
            </button>
            <span title={when(active.mergedAt ?? active.updatedAt)}>
              #{active.number} by {active.author}
            </span>
            <a href={active.url} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
          </div>
          <h2>{active.title}</h2>
          <Reader
            repo={repo}
            pr={active}
            onBuilt={() => {
              api.pullRequests(repo, state).then(
                (result) =>
                  setList((previous) =>
                    previous.kind === "loaded" && previous.value.includes(active)
                      ? { kind: "loaded", value: result.pullRequests }
                      : previous,
                  ),
                () => {},
              );
            }}
          />
        </article>
      ) : (
        <div className="empty">
          <h2>{selected && list.kind === "loaded" ? "This PR is outside the recent list" : "Choose a pull request"}</h2>
          <p>Read what changed, explore Risks and inspect the code behind each claim.</p>
        </div>
      )}
    </div>
  );
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Settings({
  repos,
  onChange,
  onDone,
}: {
  repos: WatchedRepos;
  onChange: () => Promise<void>;
  onDone: (() => void) | undefined;
}) {
  const [repo, setRepo] = useState("");
  const [baseBranch, setBaseBranch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function watch(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.watch(repo.trim(), baseBranch.trim() || undefined);
      setRepo("");
      setBaseBranch("");
      await onChange();
    } catch (failure) {
      setError(failure instanceof ApiFailure ? failure.message : message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="settings-heading" className="settings">
      <div className="list-heading">
        <h2 id="settings-heading">Watched repos</h2>
        {onDone && (
          <button type="button" className="quiet" onClick={onDone}>
            Back to PRs
          </button>
        )}
      </div>
      {repos.watchedRepos.length === 0 && (
        <p className="muted">Point LucidDiff at a repo to list its PRs. It reads GitHub with your own gh login.</p>
      )}
      <ul className="watched">
        {repos.watchedRepos.map((r) => (
          <WatchedRepoRow key={r.repo} watched={r} onChange={onChange} />
        ))}
      </ul>
      <form onSubmit={watch} className="watch-form">
        <label>
          Repo
          <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" required />
        </label>
        <label>
          Base branch
          <input value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} placeholder="default branch" />
        </label>
        <button type="submit" disabled={busy}>
          Watch repo
        </button>
      </form>
      <BuilderSettings repos={repos.watchedRepos} />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}

function WatchedRepoRow({ watched, onChange }: { watched: WatchedRepo; onChange: () => Promise<void> }) {
  const [baseBranch, setBaseBranch] = useState(watched.baseBranch);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await onChange();
    } catch (failure) {
      setError(message(failure));
    }
  }

  return (
    <li className="watched-repo">
      <a href={watched.url} target="_blank" rel="noreferrer">
        {watched.repo}
      </a>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => api.changeBaseBranch(watched.repo, baseBranch.trim()));
        }}
      >
        <label>
          Base branch
          <input value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} required />
        </label>
        <button type="submit" className="quiet" disabled={baseBranch.trim() === watched.baseBranch}>
          Save
        </button>
      </form>
      <button type="button" className="quiet danger" onClick={() => void run(() => api.unwatch(watched.repo))}>
        Stop watching
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </li>
  );
}

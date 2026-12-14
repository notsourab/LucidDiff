import { useEffect, useState } from "react";
import {
  relationId,
  type CodebaseMap,
  type CodebaseMapResponse,
  type DiagramView,
  type MapComponent,
} from "../shared/codebase-map.js";
import { DiagramSlide } from "./DiagramSlide.js";

const PER_SLIDE = 16;
const MAX_SLIDE_ELEMENTS = 60;

export function CodebaseMapView({
  repo,
  onOpenPullRequest,
}: {
  repo: string;
  onOpenPullRequest?: (number: number) => void;
}) {
  return <WatchedMap key={repo} repo={repo} onOpenPullRequest={onOpenPullRequest} />;
}

function WatchedMap({
  repo,
  onOpenPullRequest,
}: {
  repo: string;
  onOpenPullRequest: ((number: number) => void) | undefined;
}) {
  const [view, setView] = useState<CodebaseMapResponse | null>(null);
  const [failure, setFailure] = useState("");
  const [building, setBuilding] = useState(false);
  const [levelId, setLevelId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [page, setPage] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    void fetchMap(repo, "GET", request.signal).then(setView, (error: unknown) => {
      if (!request.signal.aborted) setFailure(error instanceof Error ? error.message : String(error));
    });
    return () => request.abort();
  }, [repo]);

  async function build() {
    setBuilding(true);
    setFailure("");
    try {
      setView(await fetchMap(repo, "POST"));
      setLevelId(null);
      setPage(0);
      setSelectedId(undefined);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setBuilding(false);
    }
  }

  const map = view?.map;
  const level = map?.components.find((component) => component.id === levelId);
  const children = map?.components.filter((component) => component.parentId === (level?.id ?? null)) ?? [];
  const parents = map && level ? ancestors(map, level) : [];
  const selected = map?.components.find((component) => component.id === selectedId);

  const pageCount = Math.max(1, Math.ceil(children.length / PER_SLIDE));
  const nodes = children.slice(page * PER_SLIDE, (page + 1) * PER_SLIDE);
  const visible = new Set(nodes.map(({ id }) => id));
  const byId = new Map(map?.components.map((part) => [part.id, part]));
  function atLevel(id: string) {
    let current = byId.get(id);
    while (current && !visible.has(current.id) && current.parentId) current = byId.get(current.parentId);
    return current && visible.has(current.id) ? current.id : null;
  }
  const projected = new Map<string, CodebaseMap["relations"][number]>();
  for (const edge of map?.relations ?? []) {
    const sourceId = atLevel(edge.sourceId),
      targetId = atLevel(edge.targetId);
    if (!sourceId || !targetId || sourceId === targetId) continue;
    const relation = { ...edge, sourceId, targetId };
    const id = relationId(relation);
    const existing = projected.get(id);
    if (existing) existing.references = [...existing.references, ...edge.references];
    else projected.set(id, relation);
  }
  const edges = [...projected.values()];
  const selectedRelation = projected.get(selectedId ?? "");
  const slide: DiagramView = {
    kind: level?.kind ?? "application-code",
    levelId,
    levelName: level?.name ?? "Services",
    question: "",
    nodes: nodes.map((component) => ({ ...component, change: "unchanged", claimIds: [] })),
    edges: edges
      .slice(0, MAX_SLIDE_ELEMENTS - nodes.length)
      .map((edge) => ({ ...edge, id: relationId(edge), change: "unchanged", claimIds: [] })),
  };

  function focus(id: string | null) {
    setLevelId(id);
    setPage(0);
    setSelectedId(undefined);
  }

  return (
    <section className="aw-map" aria-label="Codebase map">
      <div>
        <h2>Codebase map</h2>
        <p className="muted">
          Explore {repo} one level at a time. Select a component to inspect its sources and recent PRs.
        </p>
      </div>
      <div className="aw-map__toolbar">
        <nav aria-label="Architecture level" className="aw-map__breadcrumbs">
          <button type="button" onClick={() => focus(null)} aria-current={level ? undefined : "page"}>
            Services
          </button>
          {parents.map((parent) => (
            <button
              type="button"
              key={parent.id}
              onClick={() => focus(parent.id)}
              aria-current={parent.id === levelId ? "page" : undefined}
            >
              {parent.name}
            </button>
          ))}
        </nav>
        <button type="button" className="aw-map__build" disabled={building} onClick={() => void build()}>
          {building ? "Building map…" : "Build full map"}
        </button>
      </div>
      {failure && <p role="alert">{failure}</p>}
      {!view && !failure && (
        <p className="aw-map__status" role="status">
          Reading the Base branch…
        </p>
      )}
      {view && (
        <p className="aw-map__status" role="status">
          {view.baseBranch} ·{" "}
          {map
            ? `Checked at ${map.commit.slice(0, 8)} · ${view.mergesBehind} ${view.mergesBehind === 1 ? "merge" : "merges"} behind`
            : "Build a map to browse the architecture."}
          {map &&
            view.headCommit !== map.commit &&
            view.mergesBehind === 0 &&
            ` · Base branch at ${view.headCommit.slice(0, 8)}`}
        </p>
      )}
      {map &&
        (nodes.length ? (
          <DiagramSlide slide={slide} phase="map" selectedId={selectedId} onSelect={setSelectedId} />
        ) : (
          <p className="aw-map__status">This view has no components.</p>
        ))}
      {pageCount > 1 && (
        <nav className="aw-map__page" aria-label="Map slides">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => {
              setPage(page - 1);
              setSelectedId(undefined);
            }}
          >
            Previous
          </button>
          <span>
            {page + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={page + 1 === pageCount}
            onClick={() => {
              setPage(page + 1);
              setSelectedId(undefined);
            }}
          >
            Next
          </button>
        </nav>
      )}
      {map && selected && (
        <ComponentDetail
          repo={repo}
          map={map}
          component={selected}
          focus={focus}
          onOpenPullRequest={onOpenPullRequest}
        />
      )}
      {map && selectedRelation && (
        <section className="aw-map__detail">
          <h3>{selectedRelation.label ?? selectedRelation.kind.replace(/-/g, " ")}</h3>
          <ul>
            {selectedRelation.references.map((reference, index) => (
              <li key={index}>
                <a
                  href={sourceUrl(repo, reference.commit, reference.file, reference.startLine, reference.endLine)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {reference.file}:{reference.startLine}–{reference.endLine}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

function ComponentDetail({
  repo,
  map,
  component,
  focus,
  onOpenPullRequest,
}: {
  repo: string;
  map: CodebaseMap;
  component: MapComponent;
  focus: (id: string) => void;
  onOpenPullRequest: ((number: number) => void) | undefined;
}) {
  const recent = map.recentChanges[component.id] ?? [];
  return (
    <section className="aw-map__detail">
      <h3>{component.name}</h3>
      {map.components.some(({ parentId }) => parentId === component.id) && (
        <button className="aw-map__drill" type="button" onClick={() => focus(component.id)}>
          Open {component.name}
        </button>
      )}
      {component.openWikiUrl && (
        <p>
          <a href={component.openWikiUrl} target="_blank" rel="noreferrer">
            OpenWiki
          </a>
        </p>
      )}
      <ul>
        {component.references.map((reference, index) => (
          <li key={index}>
            <a
              href={sourceUrl(repo, reference.commit, reference.file, reference.startLine, reference.endLine)}
              target="_blank"
              rel="noreferrer"
            >
              {reference.file}:{reference.startLine}–{reference.endLine}
            </a>
          </li>
        ))}
      </ul>
      <h4>Recent PRs</h4>
      {recent.length ? (
        <ul>
          {recent.map((pr) => (
            <li key={pr.number}>
              {onOpenPullRequest ? (
                <button className="aw-map__pr" type="button" onClick={() => onOpenPullRequest(pr.number)}>
                  #{pr.number} {pr.title}
                </button>
              ) : (
                <a href={pr.url} target="_blank" rel="noreferrer">
                  #{pr.number} {pr.title}
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="aw-map__status">No recent PRs recorded.</p>
      )}
    </section>
  );
}

function ancestors(map: CodebaseMap, part: MapComponent): MapComponent[] {
  const parts = new Map(map.components.map((component) => [component.id, component]));
  const chain = [part];
  let parent = part.parentId;
  while (parent !== null) {
    const component = parts.get(parent);
    if (!component) break;
    chain.unshift(component);
    parent = component.parentId;
  }
  return chain;
}

function sourceUrl(repo: string, commit: string, file: string, start: number, end: number) {
  const path = file.split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${repo}/blob/${commit}/${path}#L${start}-L${end}`;
}

async function fetchMap(repo: string, method: "GET" | "POST", signal?: AbortSignal): Promise<CodebaseMapResponse> {
  const path = repo.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`/api/watched-repos/${path}/map`, { method, ...(signal && { signal }) });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message ?? "Could not read the Codebase map.");
  return body;
}

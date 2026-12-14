import { readFile, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { CodebaseMap, CodebaseMapResponse, MapChange, MapMerge } from "../../shared/codebase-map.js";
import type { CodeReference, Revision } from "../../shared/explanation.js";
import { applyMapChanges, graphProblem, parseMapGraph, stableMapGraph } from "../domain/codebase-map.js";
import type { GitHubError } from "../domain/github.js";
import type { WatchedRepo } from "../domain/watched-repo.js";
import type { MapGitHubGateway } from "../gateways/map-github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { FileCodebaseMapRepository } from "../repositories/codebase-map.repository.js";
import { MAP_PROCEDURE } from "./codebase-map-procedure.js";
import type { WatchedRepoError, WatchedRepos } from "./watched-repos.service.js";

export interface MapBuildInput {
  procedure: string;
  repository: string;
  baseBranch: string;
  commit: string;
  worktreePath: string;
  previousMap: CodebaseMap | null;
  signal: AbortSignal;
}

export interface MapBuildSession {
  run<T>(input: Omit<MapBuildInput, "worktreePath">, inspect: (output: unknown, path: string) => Promise<T>): Promise<T>;
}

export type CheckedMergeChanges = (map: CodebaseMap, merge: MapMerge) => Promise<MapChange[] | null>;

export type MapServiceError = WatchedRepoError
  | { kind: "map-build-unavailable" | "map-build-failed" | "map-check-failed" | "map-storage-failed"; message: string };

export class CodebaseMaps {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly shutdown = new AbortController();

  constructor(
    private readonly watchedRepos: Pick<WatchedRepos, "find">,
    private readonly github: MapGitHubGateway,
    private readonly repository: FileCodebaseMapRepository,
    private readonly session?: MapBuildSession,
    private readonly checkedMergeChanges?: CheckedMergeChanges,
  ) {}

  snapshot(repository: string, branch: string, commit?: string): Promise<CodebaseMap | null> {
    return this.repository.get(repository, branch, commit);
  }

  async checkComponentReferences(repository: string, branch: string, revision: Revision): Promise<string[]> {
    const ids = revision.blocks.flatMap((block) => block.diagram?.elements.flatMap((element) => element.componentId ? [element.componentId] : []) ?? []);
    if (!ids.length) return [];
    const map = await this.snapshot(repository, branch);
    if (!map) return ["Build the Codebase map to Check this Revision's component references."];
    const known = new Set(map.components.map(({ id }) => id));
    return [...new Set(ids)].filter((id) => !known.has(id)).map((id) => `Component ${id} is absent from the Codebase map.`);
  }

  async close(): Promise<void> {
    this.shutdown.abort();
    await Promise.allSettled(this.queues.values());
  }

  async current(repository: string): Promise<Result<CodebaseMapResponse, MapServiceError>> {
    const repo = await this.watchedRepos.find(repository);
    if (!repo.ok) return repo;
    return this.serial(repo.value, async () => {
      const branch = await this.github.getBranchHead(repo.value.id, repo.value.baseBranch);
      if (!branch.ok) return githubError(branch.error);
      try {
        let map = await this.snapshot(repo.value.id, repo.value.baseBranch);
        if (!map || map.commit === branch.value) return ok(mapResponse(repo.value, branch.value, map));
        const merged = await this.github.listMerges(repo.value.id, repo.value.baseBranch, map.commit, branch.value);
        if (!merged.ok) return githubError(merged.error);
        let applied = 0;
        for (const merge of merged.value ?? []) {
          const changes = await this.checkedMergeChanges?.(map, merge);
          if (!changes) break;
          const folded = applyMapChanges(map, changes);
          if ("problem" in folded) break;
          const priorChanges: CodebaseMap["recentChanges"] = map.recentChanges;
          const recentChanges = Object.fromEntries(folded.graph.components.map(({ id }) => {
            const previous = priorChanges[id] ?? [];
            return [id, folded.touched.has(id) ? [merge, ...previous.filter((pr) => pr.number !== merge.number)].slice(0, 10) : previous];
          }));
          map = { ...map, ...stableMapGraph(folded.graph, map), commit: merge.commit, recentChanges };
          await this.repository.save(map);
          applied += 1;
        }
        return ok(mapResponse(repo.value, branch.value, map, (merged.value?.length ?? 0) - applied));
      } catch (error) {
        return err({ kind: "map-storage-failed", message: messageOf(error) });
      }
    });
  }

  async build(repository: string): Promise<Result<CodebaseMapResponse, MapServiceError>> {
    const repo = await this.watchedRepos.find(repository);
    if (!repo.ok) return repo;
    const session = this.session;
    if (!session) return err({ kind: "map-build-unavailable", message: "Configure a builder to build the Codebase map." });

    return this.serial(repo.value, async () => {
      const { id, baseBranch } = repo.value;
      const head = await this.github.getBranchHead(id, baseBranch);
      if (!head.ok) return githubError(head.error);
      let map: CodebaseMap;
      try {
        const previousMap = await this.snapshot(id, baseBranch);
        const checked = await session.run({
          procedure: MAP_PROCEDURE, repository: id, baseBranch, commit: head.value,
          previousMap, signal: this.shutdown.signal,
        }, async (output, worktreePath) => {
          const graph = parseMapGraph(output);
          if (!graph) return err({ kind: "map-check-failed" as const, message: "The builder returned an invalid Codebase map." });
          const problem = graphProblem(graph);
          if (problem) return err({ kind: "map-check-failed" as const, message: problem });
          const refs = [...graph.components, ...graph.relations].flatMap((item) => item.references);
          const badReference = await firstBadReference(refs, worktreePath, head.value);
          if (badReference) return err({ kind: "map-check-failed" as const, message: `Invalid source reference in ${badReference.file}.` });
          if (previousMap?.commit === head.value) {
            const currentIds = new Set(graph.components.map(({ id }) => id));
            if (previousMap.components.some(({ id }) => !currentIds.has(id))) {
              return err({ kind: "map-check-failed" as const, message: "A component changed identity in a rebuild of the same commit." });
            }
          }
          return ok(stableMapGraph(graph, previousMap));
        });
        if (!checked.ok) return checked;
        const recentChanges = Object.fromEntries(checked.value.components.map(({ id: componentId }) =>
          [componentId, previousMap?.recentChanges[componentId] ?? []]));
        map = { repository: id, baseBranch, commit: head.value, ...checked.value, recentChanges };
      } catch (error) {
        return err({ kind: "map-build-failed", message: messageOf(error) });
      }
      try {
        await this.repository.save(map);
      } catch (error) {
        return err({ kind: "map-storage-failed", message: messageOf(error) });
      }
      return ok(mapResponse(repo.value, head.value, map));
    });
  }

  private serial<T>(repo: WatchedRepo, task: () => Promise<T>): Promise<T> {
    const key = JSON.stringify([repo.id.toLowerCase(), repo.baseBranch]);
    const next = (this.queues.get(key) ?? Promise.resolve()).then(task);
    this.queues.set(key, next);
    const clear = () => { if (this.queues.get(key) === next) this.queues.delete(key); };
    void next.then(clear, clear);
    return next;
  }
}

function mapResponse(repo: WatchedRepo, headCommit: string, map: CodebaseMap | null, mergesBehind = 0): CodebaseMapResponse {
  return { repository: repo.id, baseBranch: repo.baseBranch, headCommit, mergesBehind, map };
}

function githubError(error: GitHubError): Result<never, MapServiceError> {
  return err({ kind: "github-unavailable", message: error.kind === "not-found" ? "The Base branch is unavailable." : error.message });
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function firstBadReference(references: CodeReference[], worktree: string, commit: string): Promise<CodeReference | undefined> {
  const directory = await realpath(worktree);
  const linesByFile = new Map<string, number>();
  for (const source of references) {
    if (source.commit !== commit) return source;
    let lines = linesByFile.get(source.file);
    if (lines === undefined) {
      try {
        const file = await realpath(resolve(directory, source.file));
        if (!file.startsWith(directory + sep)) return source;
        const text = await readFile(file, "utf8");
        lines = text ? text.replace(/\r?\n$/, "").split("\n").length : 0;
      } catch {
        return source;
      }
      linesByFile.set(source.file, lines);
    }
    if (source.endLine > lines) return source;
  }
  return undefined;
}

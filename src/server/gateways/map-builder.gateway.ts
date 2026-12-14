import type { FileBuilderSettingsRepository } from "../repositories/builder-settings.repository.js";
import type { MapBuildInput, MapBuildSession } from "../services/codebase-maps.service.js";
import type { BuilderGateway } from "./builder.gateway.js";
import { withGitWorktree } from "./git-worktree.gateway.js";

export function mapBuildSession(builder: BuilderGateway, settings: FileBuilderSettingsRepository): MapBuildSession | undefined {
  if (!builder.buildMap) return undefined;
  const buildMap = builder.buildMap.bind(builder);
  return {
    async run<T>(input: Omit<MapBuildInput, "worktreePath">, inspect: (output: unknown, path: string) => Promise<T>) {
      const selected = await settings.load();
      return withGitWorktree({
        repository: input.repository,
        clonePath: selected.clonePaths[input.repository.toLowerCase()] ?? null,
        headSha: input.commit,
        fetchRef: `refs/heads/${input.baseBranch}`,
        signal: input.signal,
      }, async (worktreePath) => inspect(await buildMap({ ...input, worktreePath }, selected), worktreePath));
    },
  };
}

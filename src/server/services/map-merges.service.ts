import type { CodebaseMap, MapChange, MapMerge } from "../../shared/codebase-map.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";

/** A merge only advances the map after the exact PR head has a locally saved Checked Revision. */
export async function changesForMergedRevision(
  files: Pick<FileExplanationRepository, "get">, map: CodebaseMap, merge: MapMerge,
): Promise<MapChange[] | null> {
  const explanation = await files.get(map.repository, merge.number);
  const revision = explanation?.revisions.findLast(({ commit }) => commit === merge.headSha);
  if (!revision) return null;
  const diagrams = revision.blocks.flatMap((block) => block.diagrams ?? []);
  if (diagrams.length) return [...new Map(diagrams.flatMap(({ changes }) => changes)
    .map((change) => [JSON.stringify(change), change])).values()];

  const changes = new Map<string, MapChange>();
  for (const block of revision.blocks) {
    const claims = new Map(block.claims.map((claim) => [claim.id, claim]));
    for (const part of block.diagram?.elements ?? []) {
      const id = part.componentId;
      if (!id || part.change === "unchanged") continue;
      if (part.change === "added") return null;
      if (part.change === "removed") {
        if (map.components.some((component) => component.id === id)) changes.set(id, { kind: "remove-component", componentId: id });
        continue;
      }
      const references = part.claimIds.flatMap((claim) => claims.get(claim)?.references ?? [])
        .filter(({ commit }) => commit === merge.headSha);
      if (references.length) changes.set(id, { kind: "update-component", componentId: id, references });
    }
  }
  return changes.size ? [...changes.values()] : null;
}

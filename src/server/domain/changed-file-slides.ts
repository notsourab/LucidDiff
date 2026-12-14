import type { DiagramNode, DiagramView } from "../../shared/codebase-map.js";
import type { Claim, CodeReference } from "../../shared/explanation.js";
import { DATA_FILE, TERRAFORM_FILE } from "./change-blocks.js";
import type { PullRequestFile } from "./github.js";

const FILES_PER_SLIDE = 6;

/** The ordinary checked claims supply citations. An uncovered file still has its own card. */
export function changedFileSlides(files: PullRequestFile[], claims: Claim[], baseSha: string): DiagramView[] {
  const claimsByPath = new Map<string, Map<string, CodeReference[]>>();
  for (const claim of claims) {
    for (const reference of claim.references) {
      const byClaim = claimsByPath.get(reference.file) ?? new Map<string, CodeReference[]>();
      claimsByPath.set(reference.file, byClaim);
      const references = byClaim.get(claim.id) ?? [];
      references.push(reference);
      byClaim.set(claim.id, references);
    }
  }

  const nodes = [...new Map(files.map((file) => [file.path, file])).values()]
    .map((file): DiagramNode => {
      const claimIds = new Set<string>();
      const before = new Map<string, CodeReference>();
      const after = new Map<string, CodeReference>();
      const paths = file.previousPath ? [file.path, file.previousPath] : [file.path];
      for (const path of paths) {
        for (const [id, references] of claimsByPath.get(path) ?? []) {
          claimIds.add(id);
          for (const reference of references) {
            const key = JSON.stringify([reference.commit, reference.file, reference.startLine, reference.endLine]);
            if (reference.commit === baseSha && file.status !== "added") before.set(key, reference);
            if (reference.commit !== baseSha && file.status !== "removed") after.set(key, reference);
          }
        }
      }
      return {
        id: file.path,
        name: file.path,
        kind: TERRAFORM_FILE.test(file.path) ? "infrastructure" : DATA_FILE.test(file.path) ? "data-flow" : "application-code",
        parentId: null,
        change: file.status ?? "changed",
        claimIds: [...claimIds],
        ...(file.previousPath ? { previousPath: file.previousPath } : {}),
        ...(file.stats ? { fileStats: file.stats } : {}),
        references: [...before.values()],
        afterReferences: [...after.values()],
      };
    });

  const slides: DiagramView[] = [];
  for (let start = 0; start < nodes.length; start += FILES_PER_SLIDE) {
    slides.push({
      fileOverview: true,
      kind: "application-code",
      levelId: null,
      levelName: "Changed files",
      question: "Which files does this PR change?",
      nodes: nodes.slice(start, start + FILES_PER_SLIDE),
      edges: [],
    });
  }
  return slides;
}

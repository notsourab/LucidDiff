import type { Claim, CodeReference, Revision } from "../../shared/explanation.js";

interface Item {
  id: string;
  section: string;
  text: string;
  references: CodeReference[];
}

export interface RevisionDifference {
  from: number;
  to: number;
  added: Item[];
  removed: Item[];
  changed: { before: Item; after: Item }[];
}

export function compareRevisions(before: Revision, after: Revision): RevisionDifference {
  const left = items(before);
  const right = items(after);
  const difference: RevisionDifference = { from: before.number, to: after.number, added: [], removed: [], changed: [] };
  for (const [key, item] of left) {
    const next = right.get(key);
    if (!next) difference.removed.push(item);
    else if (item.text !== next.text || !sameReferences(item.references, next.references)) {
      difference.changed.push({ before: item, after: next });
    }
  }
  for (const [key, item] of right) {
    if (!left.has(key)) difference.added.push(item);
  }
  return difference;
}

function items(revision: Revision): Map<string, Item> {
  const sections = new Map<string, Item>();
  const add = (id: string, section: string, text: string, references: CodeReference[] = []) => {
    sections.set(JSON.stringify([section, id]), { id, section, text, references });
  };
  const claims = (section: string, entries: Claim[]) => {
    for (const { id, text, references } of entries) add(id, section, text, references);
  };
  const issue = revision.issue;
  add("source", "Issue", issue.source === "issue" ? `${issue.title}\n${issue.body}\n${issue.url}`
    : `From PR description\n${issue.title}\n${issue.body}`);
  add("asked", "Asked", revision.asked);
  if (revision.mixedPurpose) add("mixed", "Purpose", "This PR includes unrelated changes.");
  claims("Delivered", revision.delivered);
  claims("Out of scope", revision.outOfScope);
  claims("Uncertainty", revision.uncertainty);
  for (const risk of revision.risks) {
    const reviewLimit = risk.reviewLimit ? `\nReview cannot settle: ${risk.reviewLimit}` : "";
    add(risk.id, "Risks", `${risk.severity}${risk.challenged ? " · Challenged" : ""}\n${risk.text}${reviewLimit}`, risk.references);
  }
  for (const [index, block] of revision.blocks.entries()) {
    add(`${block.kind}-${index}`, "Blocks", `${block.title}\n${block.question}`);
    const plan = block.terraformPlan;
    if (plan) {
      add(`terraform-plan-${index}`, "Blocks", plan.status === "attached" ? `Terraform plan attached\n${plan.url}` : "Terraform plan not attached");
    }
    claims("Block claims", block.claims);
    if (block.diagram?.mode) add(`${index}-mode`, "Diagram", block.diagram.mode);
    for (const element of block.diagram?.elements ?? []) {
      const values = element.values ? ` · ${element.values.before} → ${element.values.after}` : "";
      add(`${index}-node-${element.id}`, "Diagram", `${element.label} · ${element.change}${values}`);
    }
    for (const [i, edge] of (block.diagram?.relations ?? []).entries()) {
      add(`${index}-edge-${i}`, "Diagram", `${edge.source} → ${edge.target} · ${edge.label} · ${edge.change}`);
    }
    for (const [slide, diagram] of (block.diagrams ?? []).entries()) {
      const prefix = `${index}-slide-${slide}`;
      add(prefix, "Diagram", [diagram.question, diagram.levelId ?? "Services", diagram.mapCommit.slice(0, 7),
        ...diagram.componentIds].join("\n"));
      for (const kind of ["sequence", "transitions"] as const) {
        for (const [i, step] of (diagram[kind] ?? []).entries()) {
          add(`${prefix}-${kind}-${i}`, "Diagram",
            [kind, "componentId" in step ? step.componentId : "", step.from, step.label, step.to].filter(Boolean).join(" → "),
            block.claims.find(claim => claim.id === step.claimId)?.references);
        }
      }
      if (diagram.branch) {
        const { decision, paths, join } = diagram.branch;
        for (const [i, path] of paths.entries()) {
          add(`${prefix}-path-${i}`, "Diagram", [decision, path.label, ...path.steps, path.stop ?? join].join(" → "),
            block.claims.find((claim) => claim.id === path.claimId)?.references);
        }
      }
      for (const [i, change] of diagram.changes.entries()) {
        const id = `${prefix}-change-${i}`;
        switch (change.kind) {
          case "add-component":
            add(id, "Diagram", `Added ${change.component.name} · ${change.component.id}`, change.component.references);
            break;
          case "remove-component":
            add(id, "Diagram", `Removed ${change.componentId}`);
            break;
          case "update-component": {
            const pair = change.values;
            const values = pair ? ` · ${pair.before} → ${pair.after}` : "";
            add(id, "Diagram", `Changed ${change.componentId}${values}`, change.references);
            break;
          }
          case "add-relation":
          case "remove-relation": {
            const { sourceId, kind, targetId } = change.relation;
            const relation = change.kind === "add-relation" ? change.relation : undefined;
            add(id, "Diagram", `${relation ? "Added" : "Removed"} ${sourceId} → ${targetId} · ${relation?.label ?? kind}`, relation?.references);
            break;
          }
        }
      }
    }
  }
  const { count, links } = revision.unappliedSuggestions;
  add("suggestions", "Unapplied suggestions", [String(count), ...links].join("\n"));
  for (const { id, question, options, answer, explanation } of revision.quiz) {
    add(id, "Quiz", [question, ...options, `Answer: ${options[answer]}`, explanation.text].join("\n"), explanation.references);
  }
  return sections;
}

function sameReferences(left: CodeReference[], right: CodeReference[]): boolean {
  const key = ({ file, commit, startLine, endLine }: CodeReference) => JSON.stringify([file, commit, startLine, endLine]);
  const old = left.map(key).sort();
  const next = right.map(key).sort();
  return old.length === next.length && old.every((reference, index) => reference === next[index]);
}

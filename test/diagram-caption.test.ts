import { expect, test } from "vitest";
import { actionPhase, diagramCaption, stepLabel } from "../src/client/diagram-caption.js";
import type { DiagramEdge, DiagramView } from "../src/shared/codebase-map.js";

const dependency: DiagramEdge = {
  id: "link", sourceId: "worker", targetId: "db", kind: "depends-on",
  label: "Uses the endpoint", change: "unchanged", references: [], claimIds: [],
};
const slide: DiagramView = {
  levelId: null, levelName: "Cluster", question: "What changes?", kind: "infrastructure",
  nodes: [
    { id: "worker", name: "Worker", parentId: null, kind: "infrastructure", change: "unchanged", references: [], claimIds: [] },
    { id: "db", name: "Database", parentId: null, kind: "infrastructure", change: "changed",
      values: { before: "large", after: "xlarge" }, references: [], claimIds: [] },
  ],
  edges: [dependency],
};

test("introduces the dependency before revealing the resize", () => {
  expect(diagramCaption(slide, "before")).toBeUndefined();
  expect(actionPhase(dependency, "before")).toBe("before");
  expect(stepLabel(dependency)).toBe("Dependency");
  expect(diagramCaption(slide, "before", dependency)).toBe("Worker → Database · Uses the endpoint");
  expect(diagramCaption(slide, "after")).toBe("Database · large → xlarge");
  expect(diagramCaption(slide, "after", undefined, true)).toBeUndefined();
});

test("keeps added and removed actions in the state where they exist", () => {
  const added = { ...dependency, change: "added" as const };
  const removed = { ...dependency, change: "removed" as const };
  expect(actionPhase(added, "before")).toBe("after");
  expect(actionPhase(dependency, "after")).toBe("after");
  expect(actionPhase(removed, "after")).toBe("before");
  expect(diagramCaption(slide, "before", added, true)).toBe("This step did not exist");
  expect(diagramCaption(slide, "after", removed, true)).toBe("This step was removed");
});

test("shows the changed behavior and leaves documented workflow endpoints to the renderer", () => {
  const edge = { ...dependency, beforeLabel: "Reads cache", label: "Queries database", change: "changed" as const };
  const flow = { ...slide, nodes: [], edges: [edge] };
  expect(diagramCaption(flow, "before")).toBe("Reads cache");
  expect(diagramCaption(flow, "after")).toBe("Reads cache → Queries database");
  expect(diagramCaption({ ...slide, documented: true }, "after", dependency)).toBe(dependency.label);
});

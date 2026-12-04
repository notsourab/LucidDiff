import type { BoardData, Status, WorkTask } from "@/lib/board-types";

const started = Date.now();
const timestamp = (offset: number) => new Date(started + offset * 60_000).toISOString();
const make = (id: string, title: string, status: Status, nextStep: string, estimate: string, rank: number): WorkTask => ({
  id, title, project: rank % 2 ? "Demo project" : "Sandbox project", status, nextStep, estimate,
  outcome: "An example card for the standalone board.",
  detail: "This is synthetic data. No task data is loaded from another account.",
  estimateNote: "Example range, not a deadline.", sources: [], owner: "Demo owner",
  updatedAt: timestamp(-rank), revision: 1, rank,
  activeUntil: status === "working" ? timestamp(20) : null,
});
const tasks = [
  make("working-demo", "Build the sample dashboard", "working", "Verify totals against fixtures", "15–30 min", 1),
  make("waiting-demo", "Review the demo layout", "waiting", "Waiting for reviewer feedback", "After feedback", 2),
  make("queued-demo", "Run accessibility checks", "queued", "Start after the first review", "30–45 min", 3),
  make("done-demo", "Create the sample data", "done", "No further action", "Done", 4),
];
export const dynamic = "force-dynamic";
export function GET() {
  const data: BoardData = {
    tasks, lastUpdated: timestamp(-1), serverTime: new Date().toISOString(),
    activity: [{ id: "activity-1", taskId: "working-demo", title: "Build the sample dashboard",
      message: "Started the demo dashboard.", fromStatus: "queued", toStatus: "working", createdAt: timestamp(-1) }],
  };
  return Response.json(data, {headers: {"Cache-Control": "no-store"}});
}

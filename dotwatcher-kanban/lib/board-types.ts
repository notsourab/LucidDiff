export type Status = 'queued' | 'working' | 'waiting' | 'done';
export type WorkTask = {
  id: string; title: string; project: string; outcome: string; nextStep: string;
  owner: string; status: Status; estimate: string; estimateNote: string; detail: string;
  sources: { label: string; url: string }[]; activeUntil: string | null;
  updatedAt: string; revision: number; rank: number;
};
export type Activity = { id: string; taskId: string; title: string; message: string; fromStatus: Status | null; toStatus: Status; createdAt: string };
export type BoardData = { tasks: WorkTask[]; activity: Activity[]; lastUpdated: string | null; serverTime: string };

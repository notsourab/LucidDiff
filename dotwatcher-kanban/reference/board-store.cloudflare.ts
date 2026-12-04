import { env } from 'cloudflare:workers';
import { z } from 'zod';
import type { BoardData, WorkTask } from '@/lib/board-types';
const db = () => { if (!env.DB) throw new Error('Board storage is unavailable'); return env.DB; };
export const taskSchema = z.object({
 id:z.string().regex(/^[a-z0-9-]{1,80}$/),title:z.string().min(1).max(160),project:z.string().min(1).max(80),outcome:z.string().max(600),nextStep:z.string().max(600),owner:z.string().min(1).max(80),status:z.enum(['queued','working','waiting','done']),estimate:z.string().max(120),estimateNote:z.string().max(300),detail:z.string().max(4000),sources:z.array(z.object({label:z.string().max(100),url:z.string().url().refine(u=>u.startsWith('https://'),'HTTPS required')})).max(10),activeUntil:z.string().datetime().nullable(),rank:z.number().int().min(0).max(1000)
}).strict();
export const updateSchema = z.object({ requestId:z.string().min(8).max(120), updates:z.array(z.object({task:taskSchema,expectedRevision:z.number().int().min(0),message:z.string().min(1).max(500)}).strict()).min(1).max(50) }).strict();
export async function readBoard():Promise<BoardData> {
 const [tasks,events]=await db().batch([db().prepare('SELECT id, data, revision, updated_at FROM work_tasks ORDER BY updated_at DESC'),db().prepare('SELECT id, task_id AS taskId, title, message, from_status AS fromStatus, to_status AS toStatus, created_at AS createdAt FROM activity ORDER BY created_at DESC, rowid DESC LIMIT 100')]);
 const mapped=tasks.results.map((r:any)=>({...JSON.parse(r.data),revision:r.revision,updatedAt:r.updated_at})) as WorkTask[];
 mapped.sort((a,b)=>a.rank-b.rank);
 return { tasks:mapped,activity:events.results as any,lastUpdated:tasks.results.length ? String((tasks.results[0] as any).updated_at) : null,serverTime:new Date().toISOString() };
}
export async function applyUpdate(raw:unknown) {
 const input=updateSchema.parse(raw); const database=db();
 if(await database.prepare('SELECT id FROM update_receipts WHERE id=?').bind(input.requestId).first()) return {applied:false,duplicate:true,board:await readBoard()};
 if(new Set(input.updates.map(x=>x.task.id)).size!==input.updates.length) throw new Error('Duplicate task IDs in batch');
 const before=await readBoard();const now=new Date().toISOString();const statements:D1PreparedStatement[]=[];
 for(const item of input.updates){
  const prev=before.tasks.find(t=>t.id===item.task.id);if((prev?.revision??0)!==item.expectedRevision) throw new Error('Revision conflict: '+item.task.id);
  if(item.task.activeUntil && (Date.parse(item.task.activeUntil)>Date.now()+30*60*1000 || item.task.status!=='working')) throw new Error('Active activity requires working status and a lease of 30 minutes or less');
  const serial=JSON.stringify(item.task);
  // A revision mismatch makes the statement violate NOT NULL, rolling the whole D1 batch back.
  if(prev) statements.push(database.prepare('UPDATE work_tasks SET data=CASE WHEN revision=? THEN ? ELSE NULL END, revision=revision+1, updated_at=? WHERE id=?').bind(item.expectedRevision,serial,now,item.task.id));
  else statements.push(database.prepare('INSERT INTO work_tasks (id,data,revision,updated_at) VALUES (?,?,1,?)').bind(item.task.id,serial,now));
  statements.push(database.prepare('INSERT INTO activity (id,task_id,title,message,from_status,to_status,created_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),item.task.id,item.task.title,item.message,prev?.status??null,item.task.status,now));
 }
 statements.push(database.prepare('INSERT INTO update_receipts (id,applied_at) VALUES (?,?)').bind(input.requestId,now));
 await database.batch(statements);return {applied:true,duplicate:false,board:await readBoard()};
}

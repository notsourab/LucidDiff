// PROTOTYPE (#3 follow-up). PathwaysAI PR #28 as the builder agent might write it: two Blocks,
// each a diagram *form* with one question and a narrated step list. Traced by hand from
// merge 1bd18dbe (after) and its first parent 8e04d92 (before).
import before from '../../archify-pr28/before.json';
import after from '../../archify-pr28/after.json';

export const REPO = 'https://github.com/Actual-Reality/PathwaysAI';
export const BEFORE_SHA = '8e04d9267d9af93630329d4aaf376c8cde070c98';
export const AFTER_SHA = '1bd18dbe9a5c6bb397cff40f9b98820aa3de149f';

/** A file:line at the PR's base (before) or merge (after). `rev` pins another PR's commit; PR #28's is the default. */
export interface Source { path: string; line?: number; label?: string; at: 'before' | 'after'; rev?: string }
export const link = (s: Source) => `${REPO}/blob/${s.rev ?? (s.at === 'before' ? BEFORE_SHA : AFTER_SHA)}/${s.path}${s.line ? '#L' + s.line : ''}`;

const C = 'apps/client/src/';

// ---------- Flow block ----------

export type Kind = 'frontend' | 'backend' | 'database';
export interface FlowNode { id: string; label: string; sub: string; subBefore?: string; kind: Kind; group?: string; sources: Source[] }
export interface FlowEdge { id: string; from: string; to: string; label?: string; dashed?: boolean }
export interface FlowStep {
  caption: string;
  add?: string[]; // node, edge or group ids that appear in this step
  remove?: string[]; // ids that disappear
  change?: string[]; // nodes that switch from their before to their after look
  focus?: string[]; // ids to emphasise while this step plays
  trace?: string[]; // node ids a request travels along
  dur?: number; // seconds
}
export interface FlowBlock {
  question: string;
  groups: { id: string; label: string }[];
  nodes: FlowNode[];
  edges: FlowEdge[];
  beforeOnly: string[]; // ids present only before (start visible, removed in a step)
  steps: FlowStep[];
}

type AComp = { id: string; type: string; label: string; sublabel?: string; sources?: { path: string; line?: number; label?: string }[] };
type AConn = { id: string; from: string; to: string; label?: string; variant?: string };
const groupOf: Record<string, string> = {
  'mapping-view': 'browser', 'records-queue': 'browser', 'mapping-service': 'browser',
  propose: 'server', confirm: 'server', process: 'server', 'mongo-service': 'server', adapters: 'server', repo: 'server', 'mongo-client': 'server',
};

function flowBlock(): FlowBlock {
  const b = new Map((before.components as AComp[]).map((c) => [c.id, c]));
  const nodes: FlowNode[] = (after.components as AComp[]).map((c) => ({
    id: c.id, label: c.label, sub: c.sublabel ?? '', kind: c.type as Kind, group: groupOf[c.id],
    subBefore: b.get(c.id)?.sublabel !== c.sublabel ? b.get(c.id)?.sublabel : undefined,
    sources: [
      ...(b.get(c.id)?.sources ?? []).filter(() => b.get(c.id)?.sublabel !== c.sublabel).map((s) => ({ ...s, at: 'before' as const })),
      ...(c.sources ?? []).map((s) => ({ ...s, at: 'after' as const })),
    ],
  }));
  const conn = (x: AConn): FlowEdge => ({ id: x.id, from: x.from, to: x.to, label: x.label, dashed: x.variant === 'dashed' });
  const headEdges = (after.connections as AConn[]).map(conn);
  const removed = (before.connections as AConn[]).filter((x) => !headEdges.some((h) => h.from === x.from && h.to === x.to)).map(conn);
  return {
    question: 'Where does mapping work happen now, and where is its state kept?',
    groups: [{ id: 'browser', label: 'Browser bundle' }, { id: 'server', label: 'Server only' }],
    nodes,
    edges: [...headEdges, ...removed],
    beforeOnly: removed.map((e) => e.id),
    steps: [
      { caption: 'Before: both views call an in-browser FixtureMappingService. It reads JSON fixtures and builds processed records itself; state lives in memory.', focus: ['mapping-view', 'records-queue', 'mapping-service', 'adapters', 'build-records', 'ms-adapters', 'ms-build'], dur: 4 },
      { caption: 'The browser service stops doing the work: it no longer reads fixtures or builds records, and becomes a thin HttpMappingService.', remove: ['ms-adapters', 'ms-build'], change: ['mapping-service'], focus: ['mapping-service'], dur: 3.5 },
      { caption: 'Instead it POSTs to three new API routes. Each validates its input with zod before doing anything.', add: ['server', 'propose', 'confirm', 'process', 'ms-propose', 'ms-confirm', 'ms-process'], focus: ['propose', 'confirm', 'process'], dur: 3.5 },
      { caption: 'The routes call MongoMappingService, which is server-only, so the Mongo driver never reaches the browser bundle.', add: ['mongo-service', 'propose-svc', 'confirm-svc', 'process-svc', 'svc-adapters'], focus: ['mongo-service'], dur: 3.5 },
      { caption: 'Sessions, confirmed mappings and results are now persisted through the repository to MongoDB, so they survive a reload.', add: ['repo', 'mongo-client', 'mongodb', 'svc-repo', 'repo-client', 'client-db'], focus: ['repo', 'mongo-client', 'mongodb'], dur: 3.5 },
      { caption: 'A mock-extraction script seeds the records that "process" reads, under session demo-session-mock. Real extraction will replace only this script.', add: ['mock-extraction', 'seed-repo', 'seed-adapters'], focus: ['mock-extraction'], dur: 3.5 },
      { caption: 'After: a Process records request now travels from the queue, through fetch and the API route, to MongoDB and back.', trace: ['records-queue', 'mapping-service', 'process', 'mongo-service', 'repo', 'mongo-client', 'mongodb'], dur: 5 },
    ],
  };
}

// ---------- Sequence block ----------

export interface Lane { id: string; label: string; sub: string; subAfter?: string; kind: Kind; when: 'both' | 'before' | 'after' }
export interface Msg { from: string; to: string; label: string; note: string; reply?: boolean; source: Source }
export interface SequenceBlock { question: string; title: string; lanes: Lane[]; before: Msg[]; after: Msg[] }

const B = (path: string, line: number): Source => ({ path: C + path, line, at: 'before' });
const A = (path: string, line: number): Source => ({ path: C + path, line, at: 'after' });

function sequenceBlock(): SequenceBlock {
  return {
    question: 'What happens when a Teammate clicks Process records?',
    title: 'Process records, before and after',
    lanes: [
      { id: 'queue', label: 'Records queue', sub: 'records-queue-view.tsx', kind: 'frontend', when: 'both' },
      { id: 'ms', label: 'Mapping service', sub: 'FixtureMappingService', subAfter: 'HttpMappingService', kind: 'frontend', when: 'both' },
      { id: 'mem', label: 'In-memory Maps', sub: 'module-level', kind: 'database', when: 'before' },
      { id: 'fixtures', label: 'JSON fixtures', sub: 'getAbstractionRecords', kind: 'database', when: 'before' },
      { id: 'build', label: 'Build records', sub: 'buildProcessedRecords', kind: 'backend', when: 'before' },
      { id: 'route', label: 'POST /process', sub: 'API route', kind: 'backend', when: 'after' },
      { id: 'mms', label: 'MongoMappingService', sub: 'server-only', kind: 'backend', when: 'after' },
      { id: 'repo', label: 'Abstraction repo', sub: 'MongoAbstractionRepository', kind: 'backend', when: 'after' },
      { id: 'mongodb', label: 'MongoDB', sub: 'via getDb', kind: 'database', when: 'after' },
    ],
    before: [
      { from: 'queue', to: 'ms', label: 'processRecords(sessionId, mappingRef)', note: 'The queue asks the in-browser FixtureMappingService to process records.', source: B('components/abstraction/queue/records-queue-view.tsx', 166) },
      { from: 'ms', to: 'mem', label: 'confirmedMappings.get(mappingRef)', note: 'The confirmed mapping lives in a module-level Map. A page reload loses it.', source: B('services/mapping-service.ts', 471) },
      { from: 'ms', to: 'mem', label: 'processingCache.get(key)', note: 'If the same inputs ran before, the cached result is returned.', source: B('services/mapping-service.ts', 483) },
      { from: 'ms', to: 'fixtures', label: 'getAbstractionRecords()', note: 'Records come from JSON fixtures bundled into the browser.', source: B('services/mapping-service.ts', 497) },
      { from: 'ms', to: 'build', label: 'buildProcessedRecords(extracted)', note: 'The browser builds the processed records itself.', source: B('services/mapping-service.ts', 515) },
      { from: 'ms', to: 'mem', label: 'processingCache.set(key, result)', note: 'The result is cached in memory only.', source: B('services/mapping-service.ts', 525) },
      { from: 'ms', to: 'queue', label: 'ProcessingResult', note: 'The result goes back to the queue.', reply: true, source: B('services/mapping-service.ts', 464) },
    ],
    after: [
      { from: 'queue', to: 'ms', label: 'processRecords(sessionId, mappingRef)', note: 'Same call from the queue: the view did not change.', source: A('components/abstraction/queue/records-queue-view.tsx', 166) },
      { from: 'ms', to: 'route', label: 'fetch POST /api/abstraction/process', note: 'HttpMappingService only sends the request. The work moved to the server.', source: A('services/mapping-service.ts', 59) },
      { from: 'route', to: 'mms', label: 'processRecords(parsed)', note: 'The route validates the body with zod first. Invalid input returns 400.', source: A('app/api/abstraction/process/route.ts', 33) },
      { from: 'mms', to: 'repo', label: 'getSession(sessionId)', note: 'An unknown session is now an explicit 400.', source: A('services/mongo-mapping-service.ts', 174) },
      { from: 'repo', to: 'mongodb', label: 'find (getDb)', note: 'Every repository call reaches MongoDB through lib/mongo, using MONGODB_URI.', source: A('data/repositories/abstraction-repo.ts', 302) },
      { from: 'mms', to: 'repo', label: 'getConfirmedMapping(mappingRef)', note: 'A missing mapping, or one from another session, is a 400.', source: A('services/mongo-mapping-service.ts', 180) },
      { from: 'mms', to: 'repo', label: 'getProcessingResult(…)', note: 'A stored result is returned if this ran before, now across reloads.', source: A('services/mongo-mapping-service.ts', 189) },
      { from: 'mms', to: 'repo', label: "getMockExtractedRecords('demo-session-mock')", note: 'Records come from what the mock-extraction script seeded. If none, the route returns 503.', source: A('services/mongo-mapping-service.ts', 196) },
      { from: 'mms', to: 'repo', label: 'saveProcessingResult(result)', note: 'The result is persisted in MongoDB.', source: A('services/mongo-mapping-service.ts', 225) },
      { from: 'route', to: 'ms', label: '200 ProcessingResult (JSON)', note: 'The route returns JSON to the browser.', reply: true, source: A('app/api/abstraction/process/route.ts', 43) },
      { from: 'ms', to: 'queue', label: 'ProcessingResult', note: 'The queue gets the same shape of result as before.', reply: true, source: A('services/mapping-service.ts', 59) },
    ],
  };
}

export const PR28 = {
  title: 'PR #28 · Wire MongoDB to MappingService with a mock extraction engine',
  flow: flowBlock(),
  sequence: sequenceBlock(),
};

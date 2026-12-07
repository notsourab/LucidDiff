// PROTOTYPE (#3 follow-up). PR #28 as two more classic forms: a UML class diagram and a state diagram.
// Traced by hand from merge 1bd18dbe (after) and its first parent 8e04d92 (before), like pr28.ts.
import type { FlowStep, Source } from './pr28';

const C = 'apps/client/src/';
const B = (path: string, line: number, label?: string): Source => ({ path: C + path, line, label, at: 'before' });
const A = (path: string, line: number, label?: string): Source => ({ path: C + path, line, label, at: 'after' });

// ---------- shared story shape ----------

export type EdgeStyle = 'realize' | 'extend' | 'depend' | 'assoc' | 'transition';
/** `cell` places a node on a grid (column, row) instead of letting ELK lay it out; spatial forms use it. */
export interface StoryNode { id: string; group?: string; sources: Source[]; note?: string; cell?: [number, number] }
export interface StoryEdge { id: string; from: string; to: string; label?: string; style: EdgeStyle }
export interface StoryGroup { id: string; label: string; parent?: string }
export interface StoryBlock<N extends StoryNode = StoryNode> {
  question: string;
  groups: StoryGroup[];
  nodes: N[];
  edges: StoryEdge[];
  steps: FlowStep[];
  grid?: { col: number; row: number }; // cell size when every node has a cell
}

// ---------- UML class diagram ----------

export interface Member { text: string; vis?: '+' | '-' }
export interface ClassNode extends StoryNode {
  name: string;
  stereotype?: string; // «interface», «module», ...
  attrs: Member[];
  ops: Member[];
}

const ops3: Member[] = [
  { vis: '+', text: 'proposeMapping(input): Promise<MappingView>' },
  { vis: '+', text: 'confirmMapping(input): Promise<ConfirmedMapping>' },
  { vis: '+', text: 'processRecords(input): Promise<ProcessingResult>' },
];

export const CLASS_BLOCK: StoryBlock<ClassNode> = {
  question: 'Which types implement MappingService now, and what does each depend on?',
  groups: [
    { id: 'server', label: 'server only' },
    { id: 'errors', label: 'typed errors', parent: 'server' },
  ],
  nodes: [
    { id: 'views', name: 'Abstraction views', stereotype: 'React views', attrs: [{ text: 'mapping-view.tsx' }, { text: 'records-queue-view.tsx' }], ops: [],
      sources: [A('components/abstraction/mapping/mapping-view.tsx', 95, 'proposeMapping call'), A('components/abstraction/queue/records-queue-view.tsx', 166, 'processRecords call')],
      note: 'Both views call the exported mappingService. This PR does not change them.' },
    { id: 'contract', name: 'MappingService', stereotype: 'interface', attrs: [], ops: ops3,
      sources: [A('types/abstraction-contract.ts', 271)], note: 'The contract both sides implement. Unchanged by this PR.' },
    { id: 'fixture', name: 'FixtureMappingService', attrs: [], ops: ops3,
      sources: [B('services/mapping-service.ts', 381), B('services/mapping-service.ts', 531, 'exported as mappingService')],
      note: 'The old in-browser implementation. Deleted by this PR.' },
    { id: 'state', name: 'mapping-service.ts', stereotype: 'module state', ops: [], attrs: [
      { vis: '-', text: 'knownSessions: Set<string>' },
      { vis: '-', text: 'proposalCache: Map<string, MappingView>' },
      { vis: '-', text: 'confirmedMappings: Map<string, ConfirmedMapping>' },
      { vis: '-', text: 'processingCache: Map<string, ProcessingResult>' },
    ], sources: [B('services/mapping-service.ts', 68), B('services/mapping-service.ts', 74), B('services/mapping-service.ts', 77)],
      note: 'Module-level Maps in the browser. A page reload empties them. Deleted by this PR.' },
    { id: 'http', name: 'HttpMappingService', attrs: [], ops: [
      { vis: '+', text: 'proposeMapping(input) → POST /propose' },
      { vis: '+', text: 'confirmMapping(input) → POST /confirm' },
      { vis: '+', text: 'processRecords(input) → POST /process' },
    ], sources: [A('services/mapping-service.ts', 49), A('services/mapping-service.ts', 30, 'postJson'), A('services/mapping-service.ts', 69, 'exported as mappingService')],
      note: 'The new browser implementation: every method is one fetch to an API route.' },
    { id: 'routes', group: 'server', name: 'abstraction routes', stereotype: 'route handlers', attrs: [{ vis: '-', text: 'service: MongoMappingService' }], ops: [
      { vis: '+', text: 'POST /api/abstraction/propose' },
      { vis: '+', text: 'POST /api/abstraction/confirm' },
      { vis: '+', text: 'POST /api/abstraction/process' },
    ], sources: [A('app/api/abstraction/process/route.ts', 20), A('app/api/abstraction/process/route.ts', 33, 'zod safeParse'), A('app/api/abstraction/propose/route.ts', 9), A('app/api/abstraction/confirm/route.ts', 9)],
      note: 'Each route validates its body with zod, then calls one MongoMappingService method.' },
    { id: 'mms', group: 'server', name: 'MongoMappingService', attrs: [{ vis: '-', text: 'repo: MongoAbstractionRepository' }], ops: [
      { vis: '+', text: 'constructor(repo?: MongoAbstractionRepository)' }, ...ops3,
    ], sources: [A('services/mongo-mapping-service.ts', 100), A('services/mongo-mapping-service.ts', 101, 'repo field'), A('services/mongo-mapping-service.ts', 103, 'constructor')],
      note: 'The server implementation of the same interface. Its repo field is typed as the concrete Mongo class.' },
    { id: 'irepo', group: 'server', name: 'AbstractionRepository', stereotype: 'interface', attrs: [], ops: [
      { vis: '+', text: 'saveSession(session) / getSession(id)' },
      { vis: '+', text: 'saveConfirmedMapping(m) / getConfirmedMapping(ref)' },
      { vis: '+', text: 'saveProcessingResult(r) / getProcessingResult(…)' },
      { vis: '+', text: 'saveExtractedRecords(…) / getMockExtractedRecords(id)' },
    ], sources: [A('data/repositories/abstraction-repo.ts', 217)], note: 'New persistence contract: eight methods, saves are upserts, reads return null when missing.' },
    { id: 'repo', group: 'server', name: 'MongoAbstractionRepository', attrs: [{ vis: '-', text: 'indexesPromise: Promise<void> | null' }], ops: [
      { vis: '-', text: 'ensureIndexes(): Promise<void>' },
      { vis: '+', text: '… the eight AbstractionRepository methods' },
    ], sources: [A('data/repositories/abstraction-repo.ts', 265), A('data/repositories/abstraction-repo.ts', 272, 'ensureIndexes'), A('data/repositories/abstraction-repo.ts', 247, 'COLLECTIONS')],
      note: 'Writes four collections. Every read is parsed through its zod schema.' },
    { id: 'session', group: 'server', name: 'Session', stereotype: 'interface', ops: [], attrs: [
      { vis: '+', text: 'sessionId: string' }, { vis: '+', text: 'sourceRef: SourceRef' }, { vis: '+', text: 'createdAt: string' },
    ], sources: [A('data/repositories/abstraction-repo.ts', 170)], note: 'New persisted record, created when proposeMapping sees a fresh sessionId.' },
    { id: 'mongo', group: 'server', name: 'lib/mongo.ts', stereotype: 'module', attrs: [], ops: [
      { vis: '+', text: 'getMongoClient(): Promise<MongoClient>' }, { vis: '+', text: 'getDb(): Promise<Db>' },
    ], sources: [A('lib/mongo.ts', 25), A('lib/mongo.ts', 53)], note: 'One shared client, configured by MONGODB_URI.' },
    ...([
      ['e-unknown', 'UnknownSessionError', '→ 400', 61],
      ['e-missing', 'MissingMappingError', '→ 400', 69],
      ['e-mismatch', 'SessionMappingMismatchError', '→ 400', 77],
      ['e-seed', 'SeedDataMissingError', '→ 503', 85],
    ] as const).map(([id, name, status, line]): ClassNode => ({
      id, group: 'errors', name, stereotype: 'extends Error', attrs: [{ text: status }], ops: [],
      sources: [A('services/mongo-mapping-service.ts', line), A('app/api/abstraction/process/route.ts', status === '→ 503' ? 54 : 50, 'status mapping')],
    })),
  ],
  edges: [
    { id: 'views-contract', from: 'views', to: 'contract', style: 'depend', label: 'uses' },
    { id: 'fixture-contract', from: 'fixture', to: 'contract', style: 'realize' },
    { id: 'fixture-state', from: 'fixture', to: 'state', style: 'depend', label: 'reads / writes' },
    { id: 'http-contract', from: 'http', to: 'contract', style: 'realize' },
    { id: 'http-routes', from: 'http', to: 'routes', style: 'depend', label: 'fetch' },
    { id: 'routes-mms', from: 'routes', to: 'mms', style: 'assoc', label: 'service' },
    { id: 'mms-contract', from: 'mms', to: 'contract', style: 'realize' },
    { id: 'mms-repo', from: 'mms', to: 'repo', style: 'assoc', label: 'repo' },
    { id: 'repo-irepo', from: 'repo', to: 'irepo', style: 'realize' },
    { id: 'irepo-session', from: 'irepo', to: 'session', style: 'depend' },
    { id: 'repo-mongo', from: 'repo', to: 'mongo', style: 'depend', label: 'getDb' },
    { id: 'mms-errors', from: 'mms', to: 'errors', style: 'depend', label: 'throws' },
  ],
  steps: [
    { caption: 'Before: both views depend on the MappingService interface. Its only implementation, FixtureMappingService, keeps everything in four module-level Maps in the browser.',
      focus: ['views', 'contract', 'fixture', 'state', 'views-contract', 'fixture-contract', 'fixture-state'], dur: 4.5 },
    { caption: 'FixtureMappingService and its Maps are deleted. HttpMappingService takes its place behind the same interface, so the views do not change.',
      remove: ['fixture', 'state', 'fixture-contract', 'fixture-state'], add: ['http', 'http-contract'], focus: ['http', 'contract'], dur: 4 },
    { caption: 'Each HttpMappingService method is one POST to a route handler, which validates the body with zod.',
      add: ['server', 'routes', 'http-routes'], focus: ['http', 'routes'], dur: 3.5 },
    { caption: 'On the server, MongoMappingService implements the same MappingService interface: one contract, an implementation on each side of the network.',
      add: ['mms', 'routes-mms', 'mms-contract'], focus: ['mms', 'contract', 'mms-contract'], dur: 4 },
    { caption: 'It persists through MongoAbstractionRepository, which implements the new AbstractionRepository interface and reaches MongoDB through getDb().',
      add: ['irepo', 'repo', 'session', 'mongo', 'mms-repo', 'repo-irepo', 'irepo-session', 'repo-mongo'], focus: ['repo', 'irepo', 'session', 'mongo'], dur: 4 },
    { caption: 'Worth a look in review: the repo field is typed as the concrete MongoAbstractionRepository, not the AbstractionRepository interface.',
      focus: ['mms', 'repo', 'irepo', 'mms-repo'], dur: 4 },
    { caption: 'Failures become typed errors. The process route maps them by instanceof: three to 400, SeedDataMissingError to 503. Before, they were plain Errors.',
      add: ['errors', 'e-unknown', 'e-missing', 'e-mismatch', 'e-seed', 'mms-errors'], focus: ['errors', 'e-unknown', 'e-missing', 'e-mismatch', 'e-seed', 'mms'], dur: 4 },
    { caption: 'After: the browser keeps the interface but none of the logic. All state goes through the repository to MongoDB.', dur: 4 },
  ],
};

// ---------- State diagram ----------

export interface StateNode extends StoryNode {
  label: string;
  sub?: string;
  subBefore?: string;
  kind: 'initial' | 'state' | 'error';
}

export const STATE_BLOCK: StoryBlock<StateNode> = {
  question: 'What states does a mapping session go through, and what survives a page reload?',
  groups: [],
  nodes: [
    { id: 'init', label: '', kind: 'initial', sources: [] },
    { id: 'unknown', label: 'Unknown session', sub: 'createSessionId() in the browser', kind: 'state',
      sources: [A('services/mapping-service.ts', 64, 'createSessionId')] },
    { id: 'proposed', label: 'Proposed', subBefore: 'memory: knownSessions, proposalCache', sub: 'MongoDB: abstraction_sessions', kind: 'state',
      sources: [B('services/mapping-service.ts', 436, 'proposalCache.set'), A('services/mongo-mapping-service.ts', 149, 'repo.saveSession')] },
    { id: 'confirmed', label: 'Mapping confirmed', subBefore: 'memory: confirmedMappings', sub: 'MongoDB: abstraction_mappings', kind: 'state',
      sources: [B('services/mapping-service.ts', 456, 'confirmedMappings.set'), A('services/mongo-mapping-service.ts', 168, 'repo.saveConfirmedMapping')] },
    { id: 'processed', label: 'Processed', subBefore: 'memory: processingCache', sub: 'MongoDB: abstraction_processing_results', kind: 'state',
      sources: [B('services/mapping-service.ts', 525, 'processingCache.set'), A('services/mongo-mapping-service.ts', 225, 'repo.saveProcessingResult')] },
    { id: 'rejected', label: 'Rejected', subBefore: 'throw new Error(…) in the browser', sub: 'typed error → HTTP 400', kind: 'error',
      sources: [B('services/mapping-service.ts', 469), B('services/mapping-service.ts', 473), A('services/mongo-mapping-service.ts', 176), A('services/mongo-mapping-service.ts', 182), A('app/api/abstraction/process/route.ts', 50)] },
    { id: 'noseed', label: 'No seed data', sub: 'SeedDataMissingError → HTTP 503', kind: 'error',
      sources: [A('services/mongo-mapping-service.ts', 198), A('app/api/abstraction/process/route.ts', 54)],
      note: 'Operational and retryable: run the mock-extraction script, then try again.' },
  ],
  edges: [
    { id: 'start', from: 'init', to: 'unknown', style: 'transition' },
    { id: 'propose', from: 'unknown', to: 'proposed', style: 'transition', label: 'proposeMapping' },
    { id: 'confirm', from: 'proposed', to: 'confirmed', style: 'transition', label: 'confirmMapping / new mappingRef' },
    { id: 'process', from: 'confirmed', to: 'processed', style: 'transition', label: 'processRecords' },
    { id: 'again', from: 'processed', to: 'processed', style: 'transition', label: 'processRecords (same pair) / cached result' },
    { id: 'rej-unknown', from: 'unknown', to: 'rejected', style: 'transition', label: 'processRecords [unknown session]' },
    { id: 'rej-mapping', from: 'proposed', to: 'rejected', style: 'transition', label: '[missing or other session’s mapping]' },
    { id: 'reload-p', from: 'proposed', to: 'unknown', style: 'transition', label: 'page reload' },
    { id: 'reload-c', from: 'confirmed', to: 'unknown', style: 'transition', label: 'page reload' },
    { id: 'reload-x', from: 'processed', to: 'unknown', style: 'transition', label: 'page reload' },
    { id: 'seed', from: 'confirmed', to: 'noseed', style: 'transition', label: 'processRecords [no seed]' },
  ],
  steps: [
    { caption: 'Before: a session is proposed, confirmed, then processed. Running it again returns the cached result. Every state lives in module-level Maps in the browser.',
      trace: ['init', 'unknown', 'proposed', 'confirmed', 'processed'], dur: 5 },
    { caption: 'A page reload empties those Maps, so a session in any state falls back to unknown.',
      trace: ['processed', 'unknown'], focus: ['reload-p', 'reload-c', 'reload-x', 'unknown'], dur: 4 },
    { caption: 'Now each state is a MongoDB document, so a reload no longer resets the session. The reload transitions are gone.',
      remove: ['reload-p', 'reload-c', 'reload-x'], change: ['proposed', 'confirmed', 'processed'], focus: ['proposed', 'confirmed', 'processed'], dur: 4.5 },
    { caption: 'Rejections become typed errors that the route turns into HTTP 400, instead of plain Errors thrown inside the browser.',
      change: ['rejected'], focus: ['rejected', 'rej-unknown', 'rej-mapping'], dur: 4 },
    { caption: 'New: processing reads the mock-extraction seed. Without it the route answers 503, which is retryable.',
      add: ['noseed', 'seed'], focus: ['noseed', 'seed', 'confirmed'], dur: 4 },
    { caption: 'After: the same happy path, but every state is persisted and survives a reload.',
      trace: ['init', 'unknown', 'proposed', 'confirmed', 'processed'], dur: 5 },
  ],
};

// PROTOTYPE (#3 follow-up). Writes archify before/after candidates for PathwaysAI PR #28,
// traced by hand from the merge (1bd18dbe) and its first parent (8e04d92).
import { writeFileSync } from 'node:fs';

const BASE_SHA = '8e04d9267d9af93630329d4aaf376c8cde070c98';
const HEAD_SHA = '1bd18dbe9a5c6bb397cff40f9b98820aa3de149f';
const C = 'apps/client/src/';
const S = (path, line, label) => ({ path, ...(line ? { line } : {}), ...(label ? { label } : {}) });

const node = (id, type, label, sublabel, pos, sources, extra = {}) => ({ id, type, label, sublabel, pos, size: [150, 60], sources, ...extra });

const views = [
  node('mapping-view', 'frontend', 'Mapping view', 'mapping-view.tsx', [40, 60], [S(C + 'components/abstraction/mapping/mapping-view.tsx', 7, 'imports mappingService')]),
  node('records-queue', 'frontend', 'Records queue', 'records-queue-view.tsx', [40, 200], [S(C + 'components/abstraction/queue/records-queue-view.tsx', 7, 'imports mappingService')]),
];
const adapters = (sources) => node('adapters', 'backend', 'Abstraction adapters', 'reads JSON fixtures', [700, 290], sources);
const bpr = node('build-records', 'backend', 'Build processed records', 'build-processed-records.ts', [250, 330], [S(C + 'services/build-processed-records.ts', 35)], { size: [170, 60] });

const base = {
  schema_version: 1,
  diagram_type: 'architecture',
  meta: {
    title: 'PR #28 before: fixtures-backed mapping service',
    output: 'prototypes/diagram-renderer/archify-pr28/before.html',
    quality_profile: 'showcase',
    repository: { url: 'https://github.com/Actual-Reality/PathwaysAI', provider: 'github', revision: BASE_SHA },
  },
  components: [
    ...views,
    node('mapping-service', 'frontend', 'Mapping service', 'FixtureMappingService', [250, 130], [S(C + 'services/mapping-service.ts', 381, 'FixtureMappingService')]),
    adapters([S(C + 'data/adapters/abstraction.ts')]),
    bpr,
  ],
  boundaries: [{ kind: 'region', label: 'Browser bundle', wraps: ['mapping-view', 'records-queue', 'mapping-service'] }],
  connections: [
    { id: 'mv-ms', from: 'mapping-view', to: 'mapping-service', label: 'calls' },
    { id: 'rq-ms', from: 'records-queue', to: 'mapping-service', label: 'calls' },
    { id: 'ms-adapters', from: 'mapping-service', to: 'adapters', label: 'fixtures' },
    { id: 'ms-build', from: 'mapping-service', to: 'build-records', label: 'build records' },
  ],
  cards: [
    { dot: 'slate', title: 'Before', items: ['UI calls an in-browser FixtureMappingService', 'Sessions and confirmations live in memory only'] },
  ],
};

const route = (id, verb, y, line) =>
  node(id, 'backend', `POST ${verb}`, `api/abstraction/${verb}`, [470, y], [S(C + `app/api/abstraction/${verb}/route.ts`, line, 'POST handler')], { tag: 'zod input' });

const head = {
  ...base,
  meta: {
    ...base.meta,
    title: 'PR #28 after: Mongo-backed mapping behind API routes',
    output: 'prototypes/diagram-renderer/archify-pr28/after.html',
    repository: { ...base.meta.repository, revision: HEAD_SHA },
  },
  components: [
    ...views,
    node('mapping-service', 'frontend', 'Mapping service', 'HttpMappingService', [250, 130], [S(C + 'services/mapping-service.ts', 49, 'HttpMappingService')], { tag: 'no Mongo driver' }),
    route('propose', 'propose', 30, 11),
    route('confirm', 'confirm', 130, 11),
    route('process', 'process', 230, 22),
    node('mongo-service', 'backend', 'MongoMappingService', 'server-only', [700, 130], [S(C + 'services/mongo-mapping-service.ts', 100)]),
    adapters([S(C + 'data/adapters/abstraction.ts'), S(C + 'services/mongo-mapping-service.ts', 110, 'getColumnMappings')]),
    bpr,
    node('repo', 'backend', 'Abstraction repo', 'MongoAbstractionRepository', [930, 130], [S(C + 'data/repositories/abstraction-repo.ts', 265)], { size: [170, 60] }),
    node('mongo-client', 'backend', 'Mongo client', 'lib/mongo.ts getDb', [930, 270], [S(C + 'lib/mongo.ts', 53, 'getDb')], { size: [170, 60] }),
    node('mongodb', 'database', 'MongoDB', 'MONGODB_URI', [940, 420], [S(C + 'lib/mongo.ts', 30, 'reads MONGODB_URI')]),
    node('mock-extraction', 'backend', 'Mock extraction', 'run-mock-extraction.ts', [700, 450], [S('apps/client/scripts/run-mock-extraction.ts', 160, 'runMockExtraction')], { tag: 'script' }),
  ],
  boundaries: [
    { kind: 'region', label: 'Browser bundle', wraps: ['mapping-view', 'records-queue', 'mapping-service'] },
    { kind: 'region', label: 'Server only', wraps: ['propose', 'confirm', 'process', 'mongo-service', 'adapters', 'repo', 'mongo-client'] },
  ],
  connections: [
    { id: 'mv-ms', from: 'mapping-view', to: 'mapping-service', label: 'calls' },
    { id: 'rq-ms', from: 'records-queue', to: 'mapping-service', label: 'calls' },
    { id: 'ms-propose', from: 'mapping-service', to: 'propose', label: 'fetch' },
    { id: 'ms-confirm', from: 'mapping-service', to: 'confirm', label: 'fetch' },
    { id: 'ms-process', from: 'mapping-service', to: 'process', label: 'fetch' },
    { id: 'propose-svc', from: 'propose', to: 'mongo-service' },
    { id: 'confirm-svc', from: 'confirm', to: 'mongo-service' },
    { id: 'process-svc', from: 'process', to: 'mongo-service' },
    { id: 'svc-adapters', from: 'mongo-service', to: 'adapters', label: 'column mappings' },
    { id: 'svc-repo', from: 'mongo-service', to: 'repo', label: 'persist' },
    { id: 'repo-client', from: 'repo', to: 'mongo-client', label: 'getDb' },
    { id: 'client-db', from: 'mongo-client', to: 'mongodb', label: 'driver' },
    { id: 'seed-repo', from: 'mock-extraction', to: 'repo', label: 'seed records', variant: 'dashed' },
    { id: 'seed-adapters', from: 'mock-extraction', to: 'adapters', label: 'fixtures' },
  ],
  cards: [
    { dot: 'emerald', title: 'What changed', items: ['UI now calls three API routes via fetch', 'Sessions and confirmations persist in MongoDB', 'build-processed-records is no longer called'] },
    { dot: 'amber', title: 'Why the split', items: ['Mongo driver is Node-only, kept out of the browser bundle'] },
    { dot: 'cyan', title: 'Seeded data', items: ['process reads records the mock-extraction script seeds under demo-session-mock'] },
  ],
};

writeFileSync(new URL('./before.json', import.meta.url), JSON.stringify(base, null, 2) + '\n');
writeFileSync(new URL('./after.json', import.meta.url), JSON.stringify(head, null, 2) + '\n');
console.log('wrote before.json, after.json');

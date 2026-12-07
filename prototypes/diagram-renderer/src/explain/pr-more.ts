// PROTOTYPE (#3 follow-up). Three more PathwaysAI PRs, each in the classic form that fits its kind of
// change: a deployment diagram (#246), an activity diagram (#247) and a decision table (#263).
// Traced by hand from each merge commit and its first parent; every element cites file and line.
import type { Source } from './pr28';
import type { StoryBlock, StoryNode } from './pr28-forms';

const at = (base: string, merge: string) => ({
  B: (path: string, line?: number, label?: string): Source => ({ path, line, label, at: 'before', rev: base }),
  A: (path: string, line?: number, label?: string): Source => ({ path, line, label, at: 'after', rev: merge }),
});

// ---------- #246 deployment diagram ----------

export interface DeployNode extends StoryNode {
  label: string;
  stereotype: string; // «device», «VM», «service», ...
  sub?: string;
}

const d = at('054e9207e39770a2a70db1c8b2d8bb96e23732f3', '3738e8e7c95a7465fb9c5e50a057af59f3f81f4e');
const TF = 'infra/terraform/';

export const PR246 = {
  title: 'PR #246 · Remove the OCI Bastions; admins SSH over Twingate only',
  block: {
    question: 'How can an admin reach the VMs over SSH, and from where?',
    grid: { col: 290, row: 125 },
    groups: [
      { id: 'fivos', label: 'Fivos network' },
      { id: 'dev', label: 'dev VCN · compute subnet' },
      { id: 'shared', label: 'shared inference VCN' },
    ],
    nodes: [
      { id: 'admin', cell: [0, 0], label: 'Admin laptop', stereotype: 'device', sub: 'Twingate client', sources: [d.A('README.md')] },
      { id: 'internet', cell: [3, 3], label: 'Internet', stereotype: 'network', sub: '0.0.0.0/0', sources: [],
        note: 'Per the PR description, both Bastions still accepted sessions from 0.0.0.0/0 when checked on 2026-12-02.' },
      { id: 'twingate', cell: [1, 0], group: 'fivos', label: 'Twingate connector', stereotype: 'execution environment', sub: '10.175.75.110/32',
        sources: [d.A(TF + 'modules/app-nsg/main.tf', 40, 'ingress-admin-ssh')], note: 'Added in phase 1 (#230). admin_ssh_cidrs admits it to the App VM.' },
      { id: 'bdev', cell: [2, 2], group: 'dev', label: 'Bastion pathwaysaidev', stereotype: 'OCI Bastion', sub: 'egress list: bastion_egress',
        sources: [d.B(TF + 'modules/baseline/network.tf', 284, 'oci_bastion_bastion.this'), d.B(TF + 'modules/baseline/network.tf', 162, 'bastion_egress'), d.A(TF + 'modules/baseline/network.tf', 168, 'subnet now uses deny_all')] },
      { id: 'app', cell: [2, 0], group: 'dev', label: 'App VM', stereotype: 'VM', sub: 'App NSG',
        sources: [d.B(TF + 'modules/app-nsg/main.tf', 18, 'ingress-bastion-ssh'), d.A(TF + 'modules/app-nsg/main.tf', 40, 'ingress-admin-ssh'), d.A(TF + 'modules/app-nsg/main.tf', 49, 'egress-data-ssh'), d.A(TF + 'modules/app-nsg/main.tf', 59, 'egress-inference-ssh')] },
      { id: 'data', cell: [3, 1], group: 'dev', label: 'Data VM', stereotype: 'VM', sub: 'Mongo + Neo4j',
        sources: [d.B(TF + 'modules/data-vm/network.tf', 25, 'bastion_ssh'), d.A(TF + 'modules/data-vm/network.tf', 43, 'app_ssh hop')] },
      { id: 'binf', cell: [4, 2], group: 'shared', label: 'Bastion pathwaysaiinference', stereotype: 'OCI Bastion', sub: 'egress list: inference_bastion_egress',
        sources: [d.B(TF + 'shared/inference_vm.tf', 180, 'oci_bastion_bastion.inference'), d.B(TF + 'shared/inference_vm.tf', 162, 'inference_bastion_egress')] },
      { id: 'gpu', cell: [4, 0], group: 'shared', label: 'Inference VM', stereotype: 'VM · GPU', sub: 'vLLM',
        sources: [d.B(TF + 'shared/inference_vm.tf', 77, 'inference_ssh from the Bastion'), d.A(TF + 'shared/inference_vm.tf', 79, 'SSH only from inference_ssh_cidrs')] },
    ] as DeployNode[],
    edges: [
      { id: 'admin-tg', from: 'admin', to: 'twingate', style: 'transition', label: 'Twingate' },
      { id: 'tg-app', from: 'twingate', to: 'app', style: 'transition', label: 'SSH :22' },
      { id: 'app-data', from: 'app', to: 'data', style: 'transition', label: 'ssh -J :22' },
      { id: 'app-gpu', from: 'app', to: 'gpu', style: 'transition', label: 'ssh -J :22 via LPG' },
      { id: 'net-bdev', from: 'internet', to: 'bdev', style: 'transition', label: 'Bastion session' },
      { id: 'bdev-app', from: 'bdev', to: 'app', style: 'transition', label: ':22' },
      { id: 'bdev-data', from: 'bdev', to: 'data', style: 'transition', label: ':22' },
      { id: 'net-binf', from: 'internet', to: 'binf', style: 'transition', label: 'Bastion session' },
      { id: 'binf-gpu', from: 'binf', to: 'gpu', style: 'transition', label: ':22' },
    ],
    steps: [
      { caption: 'Before: admins already SSH to the App VM over Twingate and hop from it to the Data VM and the GPU. That path was added in phase 1 (#230).',
        trace: ['admin', 'twingate', 'app', 'gpu'], dur: 4.5 },
      { caption: 'But both OCI Bastions are still up, and both accept sessions from 0.0.0.0/0: a second way in, from anywhere.',
        trace: ['internet', 'bdev', 'app'], focus: ['internet', 'bdev', 'binf', 'net-bdev', 'net-binf', 'bdev-app', 'bdev-data', 'binf-gpu'], dur: 4.5 },
      { caption: 'The dev Bastion goes, with its egress list and the SSH rules on the App and Data VMs. The subnet falls back to the emptied default list.',
        remove: ['bdev', 'net-bdev', 'bdev-app', 'bdev-data'], focus: ['bdev', 'app', 'data'], dur: 4 },
      { caption: 'The inference Bastion goes too. SSH to the GPU now comes only from the App subnets in inference_ssh_cidrs.',
        remove: ['binf', 'net-binf', 'binf-gpu', 'internet'], focus: ['binf', 'gpu', 'internet'], dur: 4 },
      { caption: 'After: one way in. Twingate to the App VM, then ssh -J to the Data VM or the GPU. No VM was replaced, and the Bastion agent stays installed for break-glass.',
        trace: ['admin', 'twingate', 'app', 'data'], dur: 5 },
    ],
  } satisfies StoryBlock<DeployNode>,
};

// ---------- #247 activity diagram ----------

export interface ActNode extends StoryNode {
  label: string;
  kind: 'initial' | 'final' | 'fail' | 'action' | 'decision';
}

const a = at('3738e8e7c95a7465fb9c5e50a057af59f3f81f4e', '23852c285729949d9d96ea031579e838abf2e578');
const SPEC = 'apps/client/e2e/smoke.spec.ts', SH = 'infra/deploy/smoke-dev.sh', CI = '.gitlab-ci.yml';

export const PR247 = {
  title: 'PR #247 · Smoke-test dev after each deploy',
  block: {
    question: 'What happens between a push to dev and promoting it to QA?',
    grid: { col: 270, row: 105 },
    groups: [
      { id: 'ci', label: 'GitLab dev pipeline' },
      { id: 'smoke', label: 'smoke-dev job (Playwright)' },
      { id: 'person', label: 'a person' },
    ],
    nodes: [
      { id: 'start', cell: [0, 0], kind: 'initial', label: '', sources: [] },
      { id: 'build', cell: [1, 0], group: 'ci', kind: 'action', label: 'build image', sources: [a.B(CI, 58), a.A(CI, 58)] },
      { id: 'publish', cell: [2, 0], group: 'ci', kind: 'action', label: 'publish release', sources: [a.B(CI, 85), a.A(CI, 85)] },
      { id: 'deploy', cell: [3, 0], group: 'ci', kind: 'action', label: 'deploy-dev to the App VM', sources: [a.B(CI, 96), a.A(CI, 97), a.A(CI, 110, 'lock: dev-app-vm')] },
      { id: 'pw', cell: [3, 1], group: 'smoke', kind: 'decision', label: 'password set?', sources: [a.A(SH, 29), a.A(SH, 30, 'SKIPPED notice')],
        note: 'Until a Maintainer adds PATHWAYS_SMOKE_PASSWORD, the job prints a notice and exits 0.' },
      { id: 'release', cell: [2, 1], group: 'smoke', kind: 'decision', label: 'site serves this commit?', sources: [a.A(SPEC, 57, 'beforeAll'), a.A(SPEC, 65, 'GET /api/release'), a.A('apps/client/src/app/(app)/api/release/route.ts')],
        note: 'deploy-dev and smoke-dev take the dev-app-vm lock one after the other, so another pipeline can deploy in between.' },
      { id: 'upload', cell: [1, 1], group: 'smoke', kind: 'action', label: 'sign in, upload a synthetic bundle', sources: [a.A('apps/client/e2e/auth.setup.ts'), a.A(SPEC, 81)] },
      { id: 'llm', cell: [0, 1], group: 'smoke', kind: 'action', label: 'LLM extraction reaches ready', sources: [a.A(SPEC, 113), a.A(SPEC, 136, 'skipped if the Inference VM is off')] },
      { id: 'query', cell: [0, 2], group: 'smoke', kind: 'action', label: 'semantic layer answers a query', sources: [a.A(SPEC, 160)] },
      { id: 'dash', cell: [1, 2], group: 'smoke', kind: 'action', label: 'dashboard shows measures', sources: [a.A(SPEC, 170)] },
      { id: 'passed', cell: [2, 2], group: 'smoke', kind: 'decision', label: 'all passed?', sources: [a.A(SH, 63), a.A(SH, 65, 'FAILED message')] },
      { id: 'red', cell: [3, 3], group: 'smoke', kind: 'fail', label: 'pipeline red, no rollback', sources: [a.A(CI, 141, 'does not roll back')],
        note: 'A failed stage keeps the later manual promote-qa job from running.' },
      { id: 'promote', cell: [4, 2], group: 'person', kind: 'action', label: 'promote-qa (manual)', sources: [a.B(CI, 120), a.A(CI, 121)] },
      { id: 'end', cell: [4, 3], kind: 'final', label: '', sources: [] },
    ] as ActNode[],
    edges: [
      { id: 'e-start', from: 'start', to: 'build', style: 'transition', label: 'push to dev' },
      { id: 'e-build', from: 'build', to: 'publish', style: 'transition' },
      { id: 'e-publish', from: 'publish', to: 'deploy', style: 'transition' },
      { id: 'e-old', from: 'deploy', to: 'promote', style: 'transition' },
      { id: 'e-deploy', from: 'deploy', to: 'pw', style: 'transition' },
      { id: 'e-pw-no', from: 'pw', to: 'promote', style: 'transition', label: '[no] skip' },
      { id: 'e-pw-yes', from: 'pw', to: 'release', style: 'transition', label: '[yes]' },
      { id: 'e-rel-no', from: 'release', to: 'red', style: 'transition', label: '[no]' },
      { id: 'e-rel-yes', from: 'release', to: 'upload', style: 'transition', label: '[yes]' },
      { id: 'e-upload', from: 'upload', to: 'llm', style: 'transition' },
      { id: 'e-llm', from: 'llm', to: 'query', style: 'transition' },
      { id: 'e-query', from: 'query', to: 'dash', style: 'transition' },
      { id: 'e-dash', from: 'dash', to: 'passed', style: 'transition' },
      { id: 'e-pass-no', from: 'passed', to: 'red', style: 'transition', label: '[no]' },
      { id: 'e-pass-yes', from: 'passed', to: 'promote', style: 'transition', label: '[yes]' },
      { id: 'e-end', from: 'promote', to: 'end', style: 'transition' },
    ],
    steps: [
      { caption: 'Before: once deploy-dev finishes, promote-qa is offered straight away. Nothing checks that the deployed site works.',
        trace: ['start', 'build', 'publish', 'deploy', 'promote', 'end'], dur: 5 },
      { caption: 'A smoke stage now sits between deploy and promote. Until a Maintainer sets the site password it skips with a notice, so no pipeline breaks on day one.',
        remove: ['e-old'], add: ['smoke', 'pw', 'e-deploy', 'e-pw-no'], focus: ['deploy', 'pw', 'promote', 'e-pw-no'], dur: 4.5 },
      { caption: 'First it checks the site serves this pipeline’s commit. If a later deploy replaced it, this release was never tested, so the run fails and it can’t be promoted.',
        add: ['release', 'red', 'e-pw-yes', 'e-rel-no'], focus: ['release', 'red', 'pw'], dur: 4.5 },
      { caption: 'Then Playwright signs in, uploads a synthetic bundle, waits for LLM extraction (skipped if the Inference VM is off), queries the semantic layer and checks the dashboard.',
        add: ['upload', 'llm', 'query', 'dash', 'e-rel-yes', 'e-upload', 'e-llm', 'e-query'], focus: ['upload', 'llm', 'query', 'dash'], dur: 5 },
      { caption: 'Any failure turns the pipeline red. Nothing rolls back; promote-qa just never opens for that commit.',
        add: ['passed', 'e-dash', 'e-pass-no', 'e-pass-yes'], focus: ['passed', 'red', 'promote'], dur: 4 },
      { caption: 'After: a release reaches promote-qa only if the deployed site passed the smoke run, or the run is not set up yet.',
        trace: ['start', 'build', 'publish', 'deploy', 'pw', 'release', 'upload', 'llm', 'query', 'dash', 'passed', 'promote', 'end'], dur: 7 },
    ],
  } satisfies StoryBlock<ActNode>,
};

// ---------- #263 decision table ----------

export interface Rule { id: string; cond: string; examples?: string; before: string; after: string; sources: Source[] }
export interface Table { id: string; title: string; condHeader: string; rules: Rule[] }
export interface TableStep { caption: string; show?: string[]; reveal?: string[]; focus?: string[]; dur?: number }
export interface DecisionBlock { question: string; tables: Table[]; steps: TableStep[] }

const g = at('a5c3e9ceb0eac0e94222b5895448696a41e09d20', '2447075679937e760275ebf72a823b48be17b3e4');
const ST = 'apps/analysis-engine/src/pathways_analysis/service/stats.py', TEST = 'apps/analysis-engine/tests/test_gender_codes.py';
const MISSING = 'missing for GENDER: the row leaves the adjusted fit';

export const PR263 = {
  title: 'PR #263 · Keep unrecognized gender codes out of survival model labels',
  block: {
    question: 'What does each raw GENDER value become in the survival model?',
    tables: [
      { id: 'codes', title: 'Normalising a raw GENDER value', condHeader: 'Raw value', rules: [
        { id: 'male', cond: 'Male', examples: '1, 1.0, M, male', before: 'code 1, the reference level', after: 'code 1, the reference level',
          sources: [g.B(ST, 812), g.A(ST, 827), g.A(TEST, 51)] },
        { id: 'female', cond: 'Female', examples: '2, 2.0, F, Female', before: 'code 2 → column GENDER_2, “Female (vs Male)”', after: 'code 2 → column GENDER_2, “Female (vs Male)”',
          sources: [g.B(ST, 814), g.A(ST, 829)] },
        { id: 'other', cond: '99 = Other', examples: '99, 99.0', before: MISSING, after: MISSING, sources: [g.B(ST, 823), g.A(ST, 839)] },
        { id: 'blank', cond: 'blank or null', examples: '“”, nan, None, <NA>', before: MISSING, after: MISSING, sources: [g.B(ST, 808), g.A(ST, 821), g.A(ST, 835)] },
        { id: 'int', cond: 'another whole number', examples: '3, 0, 1e3', before: 'its own column GENDER_3, labelled “Gender code 3”', after: MISSING,
          sources: [g.B(ST, 823), g.B(ST, 977, 'label fallback'), g.A(ST, 839), g.A(TEST, 66)] },
        { id: 'frac', cond: 'a fractional number', examples: '1.5', before: 'its own column GENDER_1.5', after: MISSING, sources: [g.B(ST, 824), g.A(ST, 837)] },
        { id: 'text', cond: 'other text', examples: 'U, Unknown, free text', before: 'its own column GENDER_U, labelled “Gender code U”', after: MISSING,
          sources: [g.B(ST, 820), g.A(ST, 835), g.A(TEST, 89)] },
      ] },
      { id: 'fit', title: 'Is GENDER fitted at all?', condHeader: 'Data has', rules: [
        { id: 'both', cond: 'Male and Female rows', before: 'fitted: Female vs Male', after: 'fitted: Female vs Male', sources: [g.B(ST, 694), g.A(ST, 710)] },
        { id: 'fonly', cond: 'Female rows, plus missing ones', before: 'fitted as Female vs missing; the missing rows drop, and age can be pruned', after: 'not fitted; every row and the age adjustment stay',
          sources: [g.B(ST, 694), g.A(ST, 710), g.A(TEST, 229)] },
        { id: 'monly', cond: 'Male rows, plus missing ones', before: 'not fitted', after: 'not fitted', sources: [g.A(ST, 710), g.A(TEST, 229)] },
      ] },
    ],
    steps: [
      { caption: 'Before: how each raw GENDER value entered the survival model. The VQI dictionary allows only 1 = Male, 2 = Female and 99 = Other.',
        show: ['codes'], dur: 4.5 },
      { caption: 'The dictionary codes, their spellings, 99 and blanks behave exactly as before.',
        reveal: ['male', 'female', 'other', 'blank'], focus: ['male', 'female', 'other', 'blank'], dur: 4 },
      { caption: 'Anything outside the dictionary used to become its own model column and forest-plot row, labelled with the raw value. Now it is missing for GENDER.',
        reveal: ['int', 'frac', 'text'], focus: ['int', 'frac', 'text'], dur: 5 },
      { caption: 'A review fix changes when GENDER is fitted: variation is judged only among recognised codes, so Female plus missing no longer fits Female vs missing.',
        show: ['fit'], reveal: ['both', 'fonly', 'monly'], focus: ['fonly'], dur: 5 },
      { caption: 'After: only codes 1 and 2 ever become model columns, and a raw value can no longer reach a label in the API response.', dur: 4 },
    ],
  } satisfies DecisionBlock,
};

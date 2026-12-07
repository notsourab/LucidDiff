// PROTOTYPE (#3 follow-up), throwaway. Real PathwaysAI PRs told through classic software diagrams, each
// animated before → after: ?variant=architecture|class|state|sequence|all (PR #28), deployment (#246),
// activity (#247), decision (#263).
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type ReactNode } from 'react';
import { PrototypeSwitcher } from './PrototypeSwitcher';
import { FlowDiagram } from './explain/FlowDiagram';
import { SequenceDiagram } from './explain/SequenceDiagram';
import { ClassDiagram } from './explain/ClassDiagram';
import { StateDiagram } from './explain/StateDiagram';
import { PR28 } from './explain/pr28';
import { PR246, PR247, PR263 } from './explain/pr-more';
import { DeploymentDiagram } from './explain/DeploymentDiagram';
import { ActivityDiagram } from './explain/ActivityDiagram';
import { DecisionTable } from './explain/DecisionTable';

const FORMS: { key: string; name: string; answers: string; pr: string; el: () => ReactNode }[] = [
  { key: 'architecture', name: 'Architecture', answers: 'which parts exist and how they connect', pr: PR28.title, el: () => <FlowDiagram block={PR28.flow} form="Architecture" /> },
  { key: 'class', name: 'Class (UML)', answers: 'which types implement what', pr: PR28.title, el: () => <ClassDiagram /> },
  { key: 'state', name: 'State', answers: 'what a session goes through', pr: PR28.title, el: () => <StateDiagram /> },
  { key: 'sequence', name: 'Sequence', answers: 'what happens on one click, in order', pr: PR28.title, el: () => <SequenceDiagram block={PR28.sequence} /> },
  { key: 'deployment', name: 'Deployment', answers: 'what runs where, and what can reach it', pr: PR246.title, el: () => <DeploymentDiagram /> },
  { key: 'activity', name: 'Activity', answers: 'which steps run, in what order, on which branch', pr: PR247.title, el: () => <ActivityDiagram /> },
  { key: 'decision', name: 'Decision table', answers: 'which inputs now give a different result', pr: PR263.title, el: () => <DecisionTable block={PR263.block} /> },
];
const PR28_FORMS = FORMS.filter((f) => f.pr === PR28.title);
const VARIANTS = [...PR28_FORMS.map((f) => ({ key: f.key, name: f.name })), { key: 'all', name: 'PR #28, all four at once' }, ...FORMS.filter((f) => f.pr !== PR28.title).map((f) => ({ key: f.key, name: f.name }))];

function Page() {
  const initial = new URLSearchParams(location.search).get('variant');
  const [variant, setVariant] = useState(VARIANTS.some((v) => v.key === initial) ? initial! : 'architecture');
  useEffect(() => { history.replaceState(null, '', `?variant=${variant}`); }, [variant]);
  const form = FORMS.find((f) => f.key === variant);
  const tab = (key: string, label: string) => (
    <button key={key} onClick={() => setVariant(key)} style={{ border: 0, borderBottom: variant === key ? '2px solid #2563eb' : '2px solid transparent', background: 'none', padding: '10px 12px', fontWeight: variant === key ? 700 : 400, cursor: 'pointer', fontSize: 13 }}>{label}</button>
  );
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '0 12px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: '#6b7280', marginRight: 4 }}>PR #28</span>
        {VARIANTS.slice(0, 5).map((v) => tab(v.key, v.key === 'all' ? 'All four' : v.name))}
        <span style={{ fontSize: 11, color: '#6b7280', margin: '0 4px 0 14px' }}>other PRs</span>
        {VARIANTS.slice(5).map((v) => tab(v.key, v.name))}
        </div>
      <div style={{ display: 'flex', gap: 12, padding: '6px 16px', borderBottom: '1px solid #e5e7eb', background: '#f8fafc', fontSize: 13 }}>
        <b>{form?.pr ?? PR28.title}</b>
        {form && <span style={{ color: '#6b7280' }}>· a {form.name.toLowerCase()} answers: {form.answers}</span>}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        {form ? <div key={form.key} style={{ height: '100%' }}>{form.el()}</div> : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', height: '100%' }}>
            {PR28_FORMS.map((f) => <div key={f.key} style={{ minHeight: 0, minWidth: 0, border: '1px solid #e5e7eb' }}>{f.el()}</div>)}
          </div>
        )}
      </div>
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);

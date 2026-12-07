// PROTOTYPE (#3 follow-up), throwaway. One real PR (PathwaysAI #28) told through four classic software
// diagrams, each animated before → after: ?variant=architecture|class|state|sequence|all.
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type ReactNode } from 'react';
import { PrototypeSwitcher } from './PrototypeSwitcher';
import { FlowDiagram } from './explain/FlowDiagram';
import { SequenceDiagram } from './explain/SequenceDiagram';
import { ClassDiagram } from './explain/ClassDiagram';
import { StateDiagram } from './explain/StateDiagram';
import { PR28 } from './explain/pr28';

const FORMS: { key: string; name: string; answers: string; el: () => ReactNode }[] = [
  { key: 'architecture', name: 'Architecture', answers: 'which parts exist and how they connect', el: () => <FlowDiagram block={PR28.flow} form="Architecture" /> },
  { key: 'class', name: 'Class (UML)', answers: 'which types implement what', el: () => <ClassDiagram /> },
  { key: 'state', name: 'State', answers: 'what a session goes through', el: () => <StateDiagram /> },
  { key: 'sequence', name: 'Sequence', answers: 'what happens on one click, in order', el: () => <SequenceDiagram block={PR28.sequence} /> },
];
const VARIANTS = [...FORMS.map((f) => ({ key: f.key, name: f.name })), { key: 'all', name: 'all four at once' }];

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
        <b style={{ marginRight: 14 }}>{PR28.title}</b>
        {VARIANTS.map((v) => tab(v.key, v.key === 'all' ? 'All four' : v.name))}
        {form && <span style={{ marginLeft: 'auto', color: '#6b7280', fontSize: 12 }}>{form.name} answers: {form.answers}</span>}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        {form ? <div key={form.key} style={{ height: '100%' }}>{form.el()}</div> : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', height: '100%' }}>
            {FORMS.map((f) => <div key={f.key} style={{ minHeight: 0, minWidth: 0, border: '1px solid #e5e7eb' }}>{f.el()}</div>)}
          </div>
        )}
      </div>
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);

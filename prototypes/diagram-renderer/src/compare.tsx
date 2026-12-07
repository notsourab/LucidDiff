// PROTOTYPE (#3 follow-up), throwaway.
// Plan: the same real PR (PathwaysAI #28) drawn two ways, switchable via ?variant=split|archify|reactflow.
// archify = authored layout compiled to static SVG (archify compare). reactflow = our live renderer fed the
// same before/after data, with change colours and a before→after slider.
import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import { neighbourhoodGraph, MARK_COLOR } from './data';
import { pr28Model } from './pr28';
import ReactFlowRenderer from './renderers/ReactFlowRenderer';
import type { RendererHandle } from './renderers/types';
import { PrototypeSwitcher } from './PrototypeSwitcher';

const VARIANTS = [
  { key: 'split', name: 'Side by side' },
  { key: 'archify', name: 'archify compare' },
  { key: 'reactflow', name: 'React Flow, same data' },
];
const model = pr28Model();

function ReactFlowPane() {
  const [t, setT] = useState(1);
  const handle = useRef<RendererHandle>(null);
  useEffect(() => { handle.current?.setGraph(neighbourhoodGraph(model, t)); }, [t]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Re-fit whenever the pane changes size (first layout, split ↔ full width, window resize).
    const b = model.bounds;
    const fit = () => handle.current?.setCamera({ cx: b.x + b.w / 2, cy: b.y + b.h / 2, z: 1 });
    const ro = new ResizeObserver(() => requestAnimationFrame(fit));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  return (
    <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '8px 12px', borderBottom: '1px solid #eee', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>React Flow</b>
        <label>Before <input type="range" min={0} max={1} step={0.01} value={t} onChange={(e) => setT(+e.target.value)} /> After</label>
        {(['added', 'removed', 'changed', 'same'] as const).map((m) => (
          <span key={m}><span style={{ display: 'inline-block', width: 10, height: 10, background: MARK_COLOR[m], borderRadius: 2, marginRight: 4 }} />{m}</span>
        ))}
      </div>
      <div ref={box} style={{ position: 'relative', flex: 1 }}>
        <ReactFlowRenderer ref={handle} initial={neighbourhoodGraph(model, t)} onNodeClick={() => {}} />
      </div>
    </div>
  );
}

function ArchifyPane() {
  return <iframe title="archify compare" src="/archify-pr28/compare.html" style={{ border: 0, width: '100%', height: '100%' }} />;
}

function Compare() {
  const initial = new URLSearchParams(location.search).get('variant');
  const [variant, setVariant] = useState(VARIANTS.some((v) => v.key === initial) ? initial! : 'split');
  useEffect(() => { history.replaceState(null, '', `?variant=${variant}`); }, [variant]);
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex' }}>
      {variant !== 'reactflow' && <div style={{ flex: 1, borderRight: '1px solid #ddd' }}><ArchifyPane /></div>}
      {variant !== 'archify' && <div style={{ flex: 1 }}><ReactFlowPane /></div>}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Compare />);

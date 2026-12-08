// PROTOTYPE (issue #3), throwaway.
// Plan: three renderer candidates for the Codebase map and changed-neighbourhood diagram,
// switchable via ?variant=A|B|C on one page, each driven by the same scripted benchmark.
// A = React Flow (DOM/SVG), B = Cytoscape.js (Canvas 2D), C = Sigma.js (WebGL).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeMap, makeNeighbourhood, mapGraph, neighbourhoodGraph, type VGraph } from './data';
import { TESTS, idleFrame, runTest, type Stats, type TestCtx } from './bench';
import type { RendererHandle, RendererProps } from './renderers/types';
import ReactFlowRenderer from './renderers/ReactFlowRenderer';
import CytoscapeRenderer from './renderers/CytoscapeRenderer';
import SigmaRenderer from './renderers/SigmaRenderer';
import { PrototypeSwitcher } from './PrototypeSwitcher';

const VARIANTS: Record<string, { name: string; C: (p: RendererProps) => React.ReactNode }> = {
  A: { name: 'React Flow · DOM/SVG', C: ReactFlowRenderer },
  B: { name: 'Cytoscape.js · Canvas 2D', C: CytoscapeRenderer },
  C: { name: 'Sigma.js · WebGL', C: SigmaRenderer },
};
const KEYS = Object.keys(VARIANTS);

declare global { interface Window { __benchMarkdown?: string } }

interface Result extends Stats { variant: string; scale: number; test: string }

const params = new URLSearchParams(location.search);
const setParam = (k: string, v: string) => {
  const p = new URLSearchParams(location.search);
  p.set(k, v);
  history.replaceState(null, '', '?' + p.toString());
};

export default function App() {
  const [variant, setVariant] = useState(KEYS.includes(params.get('variant') ?? '') ? params.get('variant')! : 'A');
  const [scenario, setScenario] = useState<'map' | 'nb'>(params.get('scenario') === 'nb' ? 'nb' : 'map');
  const [scale, setScale] = useState(+(params.get('scale') ?? 1) || 1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [t, setT] = useState(1);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const handle = useRef<RendererHandle>(null);

  const map = useMemo(() => makeMap(scale), [scale]);
  const nb = useMemo(() => makeNeighbourhood(), []);
  const graph: VGraph = scenario === 'map' ? mapGraph(map, expanded) : neighbourhoodGraph(nb, t);
  const graphRef = useRef(graph);
  graphRef.current = graph;

  useEffect(() => { setParam('variant', variant); }, [variant]);
  useEffect(() => { setParam('scenario', scenario); setParam('scale', String(scale)); }, [scenario, scale]);
  // Free play: push the current graph through the handle whenever it changes.
  useEffect(() => { if (!running) handle.current?.setGraph(graph); }, [graph, running]);
  // Fit the whole diagram whenever a renderer mounts.
  const fitKey = `${variant}-${scenario}-${scale}`;
  useEffect(() => {
    const b = scenario === 'map' ? map.bounds : nb.bounds;
    requestAnimationFrame(() => handle.current?.setCamera({ cx: b.x + b.w / 2, cy: b.y + b.h / 2, z: 1 }));
  }, [fitKey]);

  const onNodeClick = useCallback((id: string) => {
    if (scenario !== 'map') return;
    setExpanded((s) => {
      const n = new Set(s);
      const dir = map.dirOf.get(id) ?? id; // a component collapses its dir, a dir node expands
      if (n.has(dir)) n.delete(dir); else n.add(dir);
      return n;
    });
  }, [scenario, map]);

  // The scenario is passed in: run() keeps the closure of the render it started in, where `scenario` is stale.
  const ctx = (sc: 'map' | 'nb'): TestCtx => ({
    // SAFETY: run() starts from a button or autorun after the renderer has mounted and set the ref.
    handle: handle.current!,
    areaCount: map.areas.length,
    bounds: sc === 'map' ? map.bounds : nb.bounds,
    mapWith: (areas) => mapGraph(map, new Set(map.dirs.filter((d) => areas === 'all' || (areas !== 'none' && areas.some((i) => map.areas[i] === d.area))).map((d) => d.id))),
    nbAt: (x) => neighbourhoodGraph(nb, x),
  });

  const waitFrames = (n: number) => new Promise<void>((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

  async function run(variants: string[], scenarios: ('map' | 'nb')[]) {
    // The display's own frame time with nothing moving. If the page gets throttled mid-run
    // (window covered, app in background), idle frames slow down too and the result is void.
    setRunning('calibrating');
    const base = await idleFrame(60);
    baseline = base;
    const collected: Result[] = [];
    for (const v of variants) {
      for (const sc of scenarios) {
        setVariant(v); setScenario(sc);
        await waitFrames(30); // remount + first paint
        for (const test of TESTS.filter((x) => x.scenario === sc)) {
          setRunning(`${v} · ${test.label}`);
          const pre = await idleFrame(20);
          const s = await runTest(test, ctx(sc));
          const post = await idleFrame(20);
          const idle = Math.max(pre, post);
          if (!s.invalid && idle > base * 1.4 + 1) { s.invalid = `page throttled (idle ${idle.toFixed(0)} ms vs ${base.toFixed(0)} ms)`; s.pass = false; }
          const res = { ...s, variant: v, scale, test: test.id };
          collected.push(res);
          setResults((r) => [...r, res]);
        }
      }
    }
    setRunning(null);
    handle.current?.setGraph(graphRef.current);
    window.__benchMarkdown = toMarkdown(collected);
  }

  // ?autorun=1: run everything once on load (for unattended runs; read window.__benchMarkdown).
  useEffect(() => { if (params.get('autorun')) setTimeout(() => run(KEYS, ['map', 'nb']), 1500); }, []);

  const V = VARIANTS[variant];
  return (
    <div style={{ position: 'fixed', inset: 0, fontFamily: 'system-ui, sans-serif', fontSize: 13 }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        <V.C key={`${variant}-${scenario}-${scale}`} ref={handle} initial={graph} onNodeClick={onNodeClick} />
      </div>

      <div style={panel({ top: 12, left: 12, width: 330 })}>
        <b>PROTOTYPE #3 · diagram renderer</b>
        <div style={{ color: '#666', margin: '4px 0 8px' }}>Throwaway. Which renderer holds 60 fps on the largest PathwaysAI map?</div>
        <Row label="Scenario">
          <Seg value={scenario} options={[['map', 'Codebase map'], ['nb', 'Neighbourhood']]} onChange={(v) => setScenario(v as 'map' | 'nb')} disabled={!!running} />
        </Row>
        {scenario === 'map' ? (
          <>
            <Row label="Scale">
              <Seg value={String(scale)} options={[['1', '1× (PathwaysAI)'], ['2', '2×'], ['5', '5×']]} onChange={(v) => { setScale(+v); setExpanded(new Set()); }} disabled={!!running} />
            </Row>
            <Row label="Dirs">
              <button disabled={!!running} onClick={() => setExpanded(new Set(map.dirs.map((d) => d.id)))}>Expand all</button>{' '}
              <button disabled={!!running} onClick={() => setExpanded(new Set())}>Collapse all</button>
              <div style={{ color: '#666' }}>Click a dashed node to expand it, a component to collapse.</div>
            </Row>
          </>
        ) : (
          <Row label="Before→after">
            <input type="range" min={0} max={1} step={0.01} value={t} disabled={!!running} onChange={(e) => setT(+e.target.value)} style={{ width: '100%' }} />
          </Row>
        )}
        <Row label="Benchmark">
          <button disabled={!!running} onClick={() => run([variant], [scenario])}>Run this</button>{' '}
          <button disabled={!!running} onClick={() => run(KEYS, ['map', 'nb'])}>Run all renderers</button>{' '}
          <button disabled={!!running || !results.length} onClick={() => setResults([])}>Clear</button>
          <div style={{ color: '#666' }}>Keep this tab visible and don't touch the mouse while it runs. 5 s per test.</div>
        </Row>
      </div>

      <Hud graph={graph} variant={`${variant} · ${V.name}`} running={running} />
      {results.length > 0 && <Results results={results} />}
      <PrototypeSwitcher variants={KEYS.map((k) => ({ key: k, name: VARIANTS[k].name }))} current={variant} onChange={setVariant} disabled={!!running} />
    </div>
  );
}

// ---------- state surfacing ----------

function Hud({ graph, variant, running }: { graph: VGraph; variant: string; running: string | null }) {
  const [fps, setFps] = useState({ fps: 0, worst: 0 });
  useEffect(() => {
    let id = 0, prev = performance.now(), n = 0, worst = 0, since = prev;
    const f = (now: number) => {
      worst = Math.max(worst, now - prev); prev = now; n++;
      if (now - since > 500) { setFps({ fps: (n * 1000) / (now - since), worst }); n = 0; worst = 0; since = now; }
      id = requestAnimationFrame(f);
    };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div style={panel({ top: 12, right: 12, width: 260, fontVariantNumeric: 'tabular-nums' })}>
      <div><b>{variant}</b></div>
      <div>nodes {graph.nodes.length} · edges {graph.edges.length} · frames {graph.frames.length}</div>
      <div style={{ fontSize: 22, color: fps.fps >= 58 ? '#16a34a' : fps.fps >= 45 ? '#d97706' : '#dc2626' }}>
        {fps.fps.toFixed(0)} fps <span style={{ fontSize: 12, color: '#666' }}>worst frame {fps.worst.toFixed(1)} ms</span>
      </div>
      {running && <div style={{ color: '#b45309' }}>Running: {running}</div>}
    </div>
  );
}

let baseline = 0;
function env() {
  const gl = document.createElement('canvas').getContext('webgl');
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? gl!.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
  return `${navigator.userAgent}\nCPU threads ${navigator.hardwareConcurrency}, DPR ${devicePixelRatio}, viewport ${innerWidth}×${innerHeight}, idle frame ${baseline.toFixed(1)} ms, GPU ${gpu}`;
}

function toMarkdown(rs: Result[]) {
  const head = '| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |\n|---|---|---|---|---|---|---|---|---|---|';
  const rows = rs.map((r) => `| ${VARIANTS[r.variant].name} | ${r.test.startsWith('map') ? r.scale + '×' : '–'} | ${r.test} | ${r.fps.toFixed(0)} | ${r.p50.toFixed(1)} | ${r.p95.toFixed(1)} | ${r.p99.toFixed(1)} | ${r.max.toFixed(1)} | ${r.slowPct.toFixed(1)}% | ${r.invalid ? 'invalid: ' + r.invalid : r.pass ? 'yes' : 'no'} |`);
  return `Environment:\n\`\`\`\n${env()}\n\`\`\`\n\n${head}\n${rows.join('\n')}\n`;
}

function Results({ results }: { results: Result[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={panel({ bottom: 64, left: 12, right: 12, maxHeight: '40vh', overflow: 'auto', fontVariantNumeric: 'tabular-nums' })}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <b>Results (60 fps = p95 frame ≤ 17.5 ms)</b>
        <button onClick={() => { navigator.clipboard.writeText(toMarkdown(results)); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? 'Copied' : 'Copy as Markdown for issue #3'}
        </button>
      </div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="results">
        <thead><tr>{['Renderer', 'Scale', 'Test', 'fps', 'p50', 'p95', 'p99', 'max', '>20 ms', '60 fps?'].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
        <tbody>
          {results.map((r, i) => (
            <tr key={i}>
              <td style={cell}>{VARIANTS[r.variant].name}</td>
              <td style={cell}>{r.test.startsWith('map') ? r.scale + '×' : '–'}</td>
              <td style={cell}>{r.test}</td>
              <td style={cell}>{r.fps.toFixed(0)}</td>
              <td style={cell}>{r.p50.toFixed(1)}</td>
              <td style={cell}>{r.p95.toFixed(1)}</td>
              <td style={cell}>{r.p99.toFixed(1)}</td>
              <td style={cell}>{r.max.toFixed(1)}</td>
              <td style={cell}>{r.slowPct.toFixed(1)}%</td>
              <td style={{ ...cell, color: r.invalid ? '#999' : r.pass ? '#16a34a' : '#dc2626', fontWeight: 600 }}>{r.invalid ? 'invalid: ' + r.invalid : r.pass ? 'yes' : 'no'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- bits ----------

const cell: React.CSSProperties = { borderBottom: '1px solid #eee', padding: '3px 6px', textAlign: 'left', whiteSpace: 'nowrap' };
function panel(s: React.CSSProperties): React.CSSProperties {
  return { position: 'absolute', zIndex: 10, background: 'rgba(255,255,255,0.96)', border: '1px solid #ddd', borderRadius: 8, padding: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.12)', ...s };
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div style={{ margin: '6px 0' }}><div style={{ fontWeight: 600, marginBottom: 2 }}>{label}</div>{children}</div>;
}
function Seg({ value, options, onChange, disabled }: { value: string; options: [string, string][]; onChange(v: string): void; disabled?: boolean }) {
  return (
    <span>
      {options.map(([v, l]) => (
        <button key={v} disabled={disabled} onClick={() => onChange(v)} style={{ fontWeight: v === value ? 700 : 400, background: v === value ? '#e0e7ff' : undefined, marginRight: 4 }}>{l}</button>
      ))}
    </span>
  );
}

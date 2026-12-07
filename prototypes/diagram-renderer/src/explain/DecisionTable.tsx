// PROTOTYPE. Decision table form: one row per input class, the outcome before and after. Rows whose
// outcome changed are marked; unchanged rows say so. Steps reveal the After column a few rows at a time.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DecisionBlock, Rule } from './pr-more';
import { link } from './pr28';
import { useTimeline, win, lerp } from './timeline';
import { Player } from './Player';
import { ADDED, REMOVED, CHANGED } from './StoryDiagram';

export function DecisionTable({ block }: { block: DecisionBlock }) {
  const tl = useTimeline(block.steps.map((s) => s.dur ?? 4));
  const [selected, setSelected] = useState<Rule | null>(null);
  const when = useMemo(() => {
    const show: Record<string, number> = {}, reveal: Record<string, number> = {};
    block.steps.forEach((s, i) => { s.show?.forEach((id) => (show[id] ??= i)); s.reveal?.forEach((id) => (reveal[id] ??= i)); });
    return { show, reveal };
  }, [block]);
  const { step, p } = tl;
  // Bring a table into view on the step that introduces it.
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    const t = block.tables.find((x) => when.show[x.id] === step);
    if (t && step > 0) refs.current[t.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [step, block, when]);
  const last = block.steps.length - 1;
  const cur = block.steps[step];
  const phase = (k: number | undefined) => (k === undefined ? (step === last ? 1 : 0) : step > k ? 1 : step === k ? win(p, 0, 0.6) : 0);
  const focus = new Set(cur.focus ?? []);
  const ex = (t: { rules: Rule[] }) => t.rules.some((r) => r.examples);
  const btn: React.CSSProperties = { border: '1px solid #d1d5db', background: '#fff', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 12 };
  const th: React.CSSProperties = { textAlign: 'left', padding: '8px 12px', fontSize: 12, color: '#475569', borderBottom: '2px solid #cbd5e1', background: '#f8fafc' };
  const td: React.CSSProperties = { padding: '9px 12px', borderBottom: '1px solid #e5e7eb', verticalAlign: 'top', fontSize: 13.5 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>Decision table</b>
        <span style={{ color: '#374151' }}>{block.question}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#6b7280' }}>
          <span style={{ borderLeft: `4px solid ${CHANGED}`, paddingLeft: 6, marginRight: 12 }}>outcome changed</span>
          <span style={{ borderLeft: '4px solid #e5e7eb', paddingLeft: 6 }}>unchanged</span>
        </span>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: '16px 24px' }}>
          {block.tables.map((t) => {
            const a = when.show[t.id] === undefined ? 1 : phase(when.show[t.id]);
            if (a === 0) return null;
            return (
              <div key={t.id} ref={(el) => { refs.current[t.id] = el; }} style={{ opacity: a, transform: `translateY(${lerp(12, 0, a)}px)`, marginBottom: 26, maxWidth: 1100 }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>{t.title}</div>
                <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
                  <colgroup>{ex(t) && <col style={{ width: '17%' }} />}<col style={{ width: ex(t) ? '17%' : '26%' }} /><col style={{ width: ex(t) ? '33%' : '37%' }} /><col style={{ width: ex(t) ? '33%' : '37%' }} /></colgroup>
                  <thead><tr><th style={th}>{t.condHeader}</th>{ex(t) && <th style={th}>Examples</th>}<th style={th}>Before</th><th style={th}>After</th></tr></thead>
                  <tbody>
                    {t.rules.map((r) => {
                      const rv = phase(when.reveal[r.id]);
                      const changed = r.before !== r.after;
                      const dim = focus.size && !focus.has(r.id) ? 0.35 : 1;
                      const mark = rv > 0 && changed ? CHANGED : '#e5e7eb';
                      const isSel = selected?.id === r.id;
                      return (
                        <tr key={r.id} onClick={() => setSelected(r)} style={{ opacity: dim, cursor: 'pointer', background: isSel ? '#eff6ff' : focus.has(r.id) && p < 0.9 && step === tl.step ? '#fafaf9' : undefined, transition: 'opacity 200ms' }}>
                          <td style={{ ...td, borderLeft: `4px solid ${mark}`, fontWeight: 600 }}>{r.cond}</td>
                          {ex(t) && <td style={{ ...td, fontFamily: 'ui-monospace, monospace', fontSize: 12, color: '#4b5563' }}>{r.examples}</td>}
                          <td style={{ ...td, color: changed && rv > 0 ? REMOVED : '#111827', textDecoration: changed && rv > 0.5 ? 'line-through' : undefined }}>{r.before}</td>
                          <td style={{ ...td, opacity: rv, background: changed && rv > 0 ? `rgba(22,163,74,${0.1 * rv})` : undefined }}>
                            {changed ? <span style={{ color: '#14532d', fontWeight: 600 }}>{r.after}</span> : <span style={{ color: '#6b7280' }}>unchanged</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
        {selected && (
          <aside style={{ width: 300, borderLeft: '1px solid #e5e7eb', padding: 14, fontSize: 13, overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{selected.cond}</b><button onClick={() => setSelected(null)} style={{ border: 0, background: 'none', cursor: 'pointer' }}>✕</button></div>
            <p><span style={{ color: '#6b7280' }}>Before:</span> {selected.before}<br /><span style={{ color: '#6b7280' }}>After:</span> {selected.after}</p>
            <p style={{ color: selected.before === selected.after ? '#6b7280' : ADDED, fontWeight: 600 }}>{selected.before === selected.after ? 'Unchanged by this PR.' : 'Changed by this PR.'}</p>
            <b>Evidence</b>
            <ul style={{ paddingLeft: 18 }}>
              {selected.sources.map((s, i) => (
                <li key={i}><a href={link(s)} target="_blank" rel="noreferrer">{s.path.split('/').slice(-1)[0]}{s.line ? `:${s.line}` : ''}</a> <span style={{ color: '#6b7280' }}>({s.at}{s.label ? `, ${s.label}` : ''})</span></li>
              ))}
            </ul>
          </aside>
        )}
      </div>
      <Player tl={tl} captions={block.steps.map((s) => s.caption)} extra={
        <span style={{ display: 'flex', gap: 6 }}>
          <button style={btn} onClick={() => tl.goStep(0)}>Before</button>
          <button style={btn} onClick={() => tl.goStep(last)}>After</button>
        </span>
      } />
    </div>
  );
}

// PROTOTYPE. Our own sequence form: the "before" call plays message by message, the lanes then
// rearrange into the "after" set (removed lanes fade out, new ones fade in), and the "after" call plays.
import { useState } from 'react';
import type { Msg, SequenceBlock } from './pr28';
import { link } from './pr28';
import { useTimeline, win, lerp } from './timeline';
import { Player } from './Player';

const KIND: Record<string, { fill: string; bar: string }> = {
  frontend: { fill: '#eef4ff', bar: '#3b6fb6' },
  backend: { fill: '#f3f0ff', bar: '#6d4fc2' },
  database: { fill: '#ecfdf3', bar: '#2f855a' },
};
const ADDED = '#16a34a', REMOVED = '#dc2626', CHANGED = '#d97706';
const W = 1180, HEAD_Y = 16, HEAD_H = 52, ROW0 = 112, ROW = 46, LANE_W = 176;

export function SequenceDiagram({ block }: { block: SequenceBlock }) {
  const nb = block.before.length, na = block.after.length;
  const MSG = 2.2, MORPH = 3;
  const captions = [
    ...block.before.map((m, i) => `Before ${i + 1}/${nb}: ${m.note}`),
    'The call path changes: the in-memory Maps, bundled fixtures and in-browser record building leave the picture. An API route, a server-only service, a repository and MongoDB join it.',
    ...block.after.map((m, i) => `After ${i + 1}/${na}: ${m.note}`),
  ];
  const tl = useTimeline([...block.before.map(() => MSG), MORPH, ...block.after.map(() => MSG)]);
  const [selected, setSelected] = useState<Msg | null>(null);
  const { step, p } = tl;

  // The morph runs in three beats so nothing overlaps: removed lanes and old messages fade out,
  // the remaining lanes slide to their new places, then the new lanes fade in.
  const mp = step < nb ? 0 : step === nb ? p : 1;
  const gone = win(mp, 0, 0.3), m = win(mp, 0.25, 0.75), arrived = win(mp, 0.7, 1);
  const xsFor = (set: 'before' | 'after') => {
    const lanes = block.lanes.filter((l) => l.when === 'both' || l.when === set);
    const gap = (W - LANE_W) / Math.max(1, lanes.length - 1);
    return Object.fromEntries(lanes.map((l, i) => [l.id, LANE_W / 2 + i * gap]));
  };
  const xb = xsFor('before'), xa = xsFor('after');
  const laneX = (id: string) => lerp(xb[id] ?? xa[id], xa[id] ?? xb[id], m);
  const laneOp = (when: string) => (when === 'before' ? 1 - gone : when === 'after' ? arrived : 1);
  const H = ROW0 + Math.max(nb, na) * ROW + 10;

  // Message k of a phase: drawn fully if earlier, drawing now if current, hidden if later.
  const msgState = (phase: 'before' | 'after', k: number) => {
    const s = phase === 'before' ? k : nb + 1 + k;
    if (step > s) return 1;
    if (step === s) return win(p, 0, 0.6);
    return 0;
  };
  const current: Msg | undefined = step < nb ? block.before[step] : step > nb ? block.after[step - nb - 1] : undefined;

  const arrow = (msg: Msg, k: number, phase: 'before' | 'after') => {
    const d = msgState(phase, k);
    const phaseOp = phase === 'before' ? 1 - gone : arrived;
    if (d === 0 || phaseOp === 0) return null;
    const y = ROW0 + k * ROW;
    const x1 = laneX(msg.from), x2 = laneX(msg.to);
    const xe = lerp(x1, x2, d);
    const isCur = msg === current;
    const color = phase === 'after' ? (isCur ? '#1d4ed8' : '#374151') : isCur ? '#1d4ed8' : '#6b7280';
    const dir = Math.sign(x2 - x1) || 1;
    return (
      <g key={phase + k} opacity={phaseOp * (isCur || !current ? 1 : 0.55)} style={{ cursor: 'pointer' }} onClick={() => setSelected(msg)}>
        <rect x={Math.min(x1, x2)} y={y - 22} width={Math.abs(x2 - x1)} height={30} fill="transparent" />
        <line x1={x1} y1={y} x2={xe} y2={y} stroke={color} strokeWidth={isCur ? 2.2 : 1.5} strokeDasharray={msg.reply ? '6 4' : undefined} />
        {d > 0.95 && <path d={`M${x2},${y} l${-9 * dir},-5 l0,10 z`} fill={color} />}
        <text x={(x1 + x2) / 2} y={y - 7} textAnchor="middle" fontSize={11.5} fontFamily="ui-monospace, monospace" fill={color} opacity={d > 0.5 ? 1 : 0}>{msg.label}</text>
        {isCur && d < 0.999 && <circle cx={xe} cy={y} r={6} fill="#2563eb" stroke="#fff" strokeWidth={2} />}
      </g>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>Sequence</b>
        <span style={{ color: '#374151' }}>{block.question}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: m < 0.5 ? '#6b7280' : ADDED }}>{m < 0.5 ? 'BEFORE' : 'AFTER'}</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ flex: 1, minWidth: 0, height: '100%' }} preserveAspectRatio="xMidYMid meet">
          {block.lanes.map((l) => {
            const op = laneOp(l.when);
            if (op <= 0.001) return null;
            const x = laneX(l.id), k = KIND[l.kind];
            const mark = l.when === 'after' ? ADDED : l.when === 'before' ? REMOVED : l.subAfter ? CHANGED : '#cbd5e1';
            const showMark = (l.when === 'after' && m > 0) || (l.when === 'before' && step >= nb) || (l.subAfter && m > 0);
            return (
              <g key={l.id} opacity={op}>
                <line x1={x} y1={HEAD_Y + HEAD_H} x2={x} y2={H - 4} stroke="#d1d5db" strokeDasharray="4 4" />
                <g transform={`translate(${x - LANE_W / 2 + 6},${HEAD_Y})`}>
                  <rect width={LANE_W - 12} height={HEAD_H} rx={7} fill={k.fill} stroke={showMark ? mark : '#cbd5e1'} strokeWidth={showMark ? 2 : 1} />
                  <rect width={5} height={HEAD_H} rx={2} fill={k.bar} />
                  <text x={(LANE_W - 12) / 2 + 2} y={21} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="#111827">{l.label}</text>
                  {l.subAfter ? (
                    <>
                      <text x={(LANE_W - 12) / 2 + 2} y={38} textAnchor="middle" fontSize={10} fontFamily="ui-monospace, monospace" fill="#6b7280" opacity={1 - m}>{l.sub}</text>
                      <text x={(LANE_W - 12) / 2 + 2} y={38} textAnchor="middle" fontSize={10} fontFamily="ui-monospace, monospace" fill={CHANGED} opacity={m}>{l.subAfter}</text>
                    </>
                  ) : (
                    <text x={(LANE_W - 12) / 2 + 2} y={38} textAnchor="middle" fontSize={10} fontFamily="ui-monospace, monospace" fill="#6b7280">{l.sub}</text>
                  )}
                </g>
              </g>
            );
          })}
          {block.before.map((msg, k) => arrow(msg, k, 'before'))}
          {block.after.map((msg, k) => arrow(msg, k, 'after'))}
        </svg>
        {selected && (
          <aside style={{ width: 280, borderLeft: '1px solid #e5e7eb', padding: 14, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>{selected.label}</b><button onClick={() => setSelected(null)} style={{ border: 0, background: 'none', cursor: 'pointer' }}>✕</button></div>
            <p>{selected.note}</p>
            <b>Evidence</b>
            <p><a href={link(selected.source)} target="_blank" rel="noreferrer">{selected.source.path.split('/').slice(-2).join('/')}:{selected.source.line}</a> <span style={{ color: '#6b7280' }}>({selected.source.at})</span></p>
          </aside>
        )}
      </div>
      <Player tl={tl} captions={captions} />
    </div>
  );
}

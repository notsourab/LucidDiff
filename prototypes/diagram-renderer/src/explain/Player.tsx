// PROTOTYPE. Transport + narration under a diagram.
import type { Timeline } from './timeline';

export function Player({ tl, captions, extra }: { tl: Timeline; captions: string[]; extra?: React.ReactNode }) {
  const btn: React.CSSProperties = { border: '1px solid #d1d5db', background: '#fff', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: 13 };
  return (
    <div style={{ borderTop: '1px solid #e5e7eb', padding: '10px 16px 60px', background: '#fafafa' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button style={btn} onClick={() => tl.goStep(tl.step - 1)} aria-label="Previous step">◀</button>
        <button style={{ ...btn, width: 76, fontWeight: 600 }} onClick={() => (tl.playing ? tl.pause() : tl.play())}>{tl.playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button style={btn} onClick={() => tl.goStep(tl.step + 1)} aria-label="Next step">▶</button>
        <div style={{ position: 'relative', flex: 1, height: 24 }}>
          <input type="range" min={0} max={tl.total} step={0.01} value={tl.t} onChange={(e) => tl.seek(+e.target.value)} style={{ width: '100%', margin: 0, position: 'absolute', top: 4 }} aria-label="Timeline" />
          {tl.starts.slice(1).map((s, i) => (
            <div key={i} style={{ position: 'absolute', left: `${(100 * s) / tl.total}%`, top: 18, width: 1, height: 6, background: '#9ca3af' }} />
          ))}
        </div>
        <span style={{ fontVariantNumeric: 'tabular-nums', color: '#6b7280', fontSize: 12, minWidth: 72, whiteSpace: 'nowrap', textAlign: 'right' }}>step {tl.step + 1} / {captions.length}</span>
        {extra}
      </div>
      <div style={{ marginTop: 8, fontSize: 15, lineHeight: 1.45, minHeight: 44, color: '#111827' }} data-testid="caption">{captions[tl.step]}</div>
    </div>
  );
}

// PROTOTYPE switcher bar: ← variant →, also the arrow keys. Not part of any design under test.
import { useEffect } from 'react';

interface Props {
  variants: { key: string; name: string }[];
  current: string;
  onChange(key: string): void;
  disabled?: boolean;
}

export function PrototypeSwitcher({ variants, current, onChange, disabled }: Props) {
  const i = variants.findIndex((v) => v.key === current);
  const go = (d: number) => !disabled && onChange(variants[(i + d + variants.length) % variants.length].key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  const btn: React.CSSProperties = { background: 'none', border: 'none', color: '#fff', fontSize: 18, cursor: 'pointer', padding: '0 10px' };
  return (
    <div style={{ position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 20, background: '#111', color: '#fff', borderRadius: 999, padding: '6px 8px', boxShadow: '0 4px 16px rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'system-ui, sans-serif', fontSize: 13, opacity: disabled ? 0.5 : 1 }}>
      <button style={btn} onClick={() => go(-1)} aria-label="Previous variant">←</button>
      <span data-testid="variant-label">{current} ({variants[i]?.name})</span>
      <button style={btn} onClick={() => go(1)} aria-label="Next variant">→</button>
    </div>
  );
}

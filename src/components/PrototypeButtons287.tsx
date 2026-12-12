// PROTOTYPE #287 — throwaway, branch prototype/287-buttons only, never merged.
// ?variant=A|B|C sets <html data-p287>, read by the prototype CSS at the end of index.css.
// All variants: normal button = field height (46 px), small = 36 px (grilling Q2–Q4).
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

const VARIANTS = {
  A: 'row actions: small pills · icon buttons 32 px (as today)',
  B: 'row actions: links · icon buttons 36 px',
  C: 'row actions: round icon buttons 36 px · icon buttons 36 px',
} as const;
type Variant = keyof typeof VARIANTS;

export function PrototypeButtons287() {
  const [params, setParams] = useSearchParams();
  const v = params.get('variant');
  const variant: Variant = v === 'B' || v === 'C' ? v : 'A';
  useEffect(() => { document.documentElement.dataset.p287 = variant; }, [variant]);
  const keys = Object.keys(VARIANTS) as Variant[];
  const go = (step: number) => {
    const p = new URLSearchParams(params);
    p.set('variant', keys[(keys.indexOf(variant) + step + keys.length) % keys.length]);
    setParams(p, { replace: true });
  };
  if (import.meta.env.PROD) return null;
  return (
    <div className="fixed bottom-between-lg left-1/2 -translate-x-1/2 z-50 flex items-center gap-between-md rounded-full bg-text text-surface px-inside-lg py-inside-sm shadow-overlay text-sm">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">←</button>
      <span>PROTOTYPE #287 · {variant} ({VARIANTS[variant]})</span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">→</button>
    </div>
  );
}

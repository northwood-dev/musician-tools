import { useEffect, useState } from 'react';
import './looks.css';

// PROTOTYPE — phase B look (#267). Throwaway, on the prototype/phase-b-look branch only.
// A floating bar (dev builds only) that sets data attributes on <html>; looks.css turns them
// into token values for the whole app. State lives in the URL (?look=&accent=&title=&mono=)
// so a combination is shareable and survives a reload. ← / → cycle the look.

const LOOKS = [
  ['off', 'Today'],
  ['B', 'B · Calm'],
  ['B2', 'B2 · Airy'],
  ['B3', 'B3 · Compact'],
  ['B4', 'B4 · Deep navy'],
] as const;
const ACCENTS = [['brand', 'Brand blue'], ['pink', 'Pink'], ['amber', 'Amber']] as const;
const TITLES = [['system', 'System'], ['space', 'Space Grotesk'], ['bricolage', 'Bricolage']] as const;
const MONOS = [['none', 'No mono'], ['jetbrains', 'JetBrains Mono'], ['plex', 'IBM Plex Mono']] as const;

// Sensible defaults per look, until the user picks otherwise.
const DEFAULTS: Record<string, { accent: string; title: string; mono: string }> = {
  off: { accent: 'none', title: 'system', mono: 'none' },
  A: { accent: 'pink', title: 'space', mono: 'jetbrains' },
  B: { accent: 'amber', title: 'system', mono: 'none' },
  C: { accent: 'brand', title: 'bricolage', mono: 'plex' },
  B2: { accent: 'brand', title: 'system', mono: 'none' },
  B3: { accent: 'brand', title: 'system', mono: 'jetbrains' },
  B4: { accent: 'brand', title: 'space', mono: 'none' },
  D1: { accent: 'brand', title: 'space', mono: 'jetbrains' },
  D2: { accent: 'amber', title: 'system', mono: 'jetbrains' },
  D3: { accent: 'brand', title: 'bricolage', mono: 'plex' },
};

function readParams() {
  const p = new URLSearchParams(window.location.search);
  const look = p.get('look') ?? 'off';
  const d = DEFAULTS[look] ?? DEFAULTS.off;
  return { look, accent: p.get('accent') ?? d.accent, title: p.get('title') ?? d.title, mono: p.get('mono') ?? d.mono };
}

function apply(s: ReturnType<typeof readParams>) {
  const html = document.documentElement;
  const set = (name: string, value: string | null) => (value ? html.setAttribute(name, value) : html.removeAttribute(name));
  set('data-look', s.look === 'off' ? null : s.look);
  set('data-accent', s.look === 'off' || s.accent === 'none' ? null : s.accent);
  set('data-title-font', s.look === 'off' || s.title === 'system' ? null : s.title);
  set('data-mono-font', s.look === 'off' || s.mono === 'none' ? null : s.mono);
}

export function LookSwitcher() {
  const [state, setState] = useState(readParams);

  useEffect(() => {
    apply(state);
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(state)) url.searchParams.set(k, v);
    window.history.replaceState(window.history.state, '', url);
  }, [state]);

  // The app's own navigation drops the query: re-apply the look's params on every page.
  useEffect(() => {
    const keep = () => {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('look')) {
        for (const [k, v] of Object.entries(state)) url.searchParams.set(k, v);
        window.history.replaceState(window.history.state, '', url);
      }
    };
    const id = window.setInterval(keep, 400);
    return () => window.clearInterval(id);
  }, [state]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const i = LOOKS.findIndex(([k]) => k === state.look);
      const next = LOOKS[(i + (e.key === 'ArrowRight' ? 1 : LOOKS.length - 1)) % LOOKS.length][0];
      setState({ look: next, ...DEFAULTS[next] });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.look]);

  const select = (key: 'accent' | 'title' | 'mono', options: readonly (readonly [string, string])[]) => (
    <select
      value={state[key]}
      onChange={e => setState(s => ({ ...s, [key]: e.target.value }))}
      disabled={state.look === 'off'}
      style={{ background: '#27272a', color: '#fafafa', border: '1px solid #52525b', borderRadius: 6, padding: '2px 6px', fontSize: 12 }}
    >
      {key === 'accent' && <option value="none">Today's accent</option>}
      {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );

  return (
    <div
      style={{
        position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 9999,
        display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 9999,
        background: '#09090b', color: '#fafafa', boxShadow: '0 8px 24px rgba(0,0,0,.45)', fontSize: 12,
        fontFamily: 'system-ui, sans-serif', border: '1px solid #3f3f46',
      }}
    >
      <strong style={{ marginRight: 4, color: '#fbbf24' }}>PROTOTYPE</strong>
      {LOOKS.map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => setState({ look: k, ...DEFAULTS[k] })}
          style={{
            padding: '3px 10px', borderRadius: 9999, border: '1px solid #52525b', cursor: 'pointer', fontSize: 12, whiteSpace: 'nowrap',
            background: state.look === k ? '#fafafa' : 'transparent', color: state.look === k ? '#09090b' : '#fafafa',
          }}
        >
          {label}
        </button>
      ))}
      {select('accent', ACCENTS)}
      {select('title', TITLES)}
      {select('mono', MONOS)}
    </div>
  );
}

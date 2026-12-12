import { readFileSync } from 'fs';
import { join } from 'path';
import { classOffences, isArbitrary, SRC } from '../test/driftGuard';

// #270 drift guard: the global stylesheet's shared classes (buttons, fields, labels, glass,
// divider, gradient text, headings, body, checkboxes) are built on the design tokens
// (ADR 0001). In its @apply rules: no `dark:` (light and dark come with the tokens), no raw
// palette colour, spacing only from the intent scale, no arbitrary value, and radii, shadows
// and type on their closed scales.
const CSS = readFileSync(join(SRC, 'index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Every class of every @apply (the regexes and the tokenizer are shared with the other guards,
// src/test/driftGuard.ts). In @apply every word is a class, so a spacing must be ON the intent
// scale, not merely off Tailwind's default steps as in a source file.
export function offenders(css: string): string[] {
  return [...css.matchAll(/@apply\s+([^;]+);/g)].flatMap(m => m[1].trim().split(/\s+/)).flatMap(raw => [
    ...classOffences(raw, 'scale'),
    ...(isArbitrary(raw) ? [`${raw}: an arbitrary value (name it in the theme, tokens.css)`] : []),
  ]);
}

test('the guard catches what it should (probe)', () => {
  expect(offenders('.a { @apply bg-surface-raised text-text px-inside-md gap-between-sm; }')).toEqual([]);
  expect(offenders('.a { @apply dark:bg-surface; }')).toHaveLength(1);
  expect(offenders('.a { @apply hover:bg-gray-200 text-white border-brand-500/40; }')).toHaveLength(3);
  expect(offenders('.a { @apply px-3 mb-2 space-y-4; }')).toHaveLength(3);
  expect(offenders('.a { @apply text-sm font-medium rounded-lg border shadow-raised; }')).toEqual([]);
  expect(offenders('.a { @apply rounded sm:text-4xl font-bold shadow-xs rounded-xl; }')).toHaveLength(5);
  expect(offenders('.a { @apply min-h-[44px] p-(--x); }')).toHaveLength(2);
});

test('the global stylesheet is built on tokens: no dark:, no raw colour, no off-scale spacing, radius, shadow or type', () => {
  expect(offenders(CSS)).toEqual([]);
});

// #282 — phase B: the shared buttons are pills (fully rounded), the Calm · Airy shape.
test('the shared buttons are pills', () => {
  for (const name of ['btn-primary', 'btn-secondary', 'btn-danger']) {
    const rule = new RegExp(`\\.${name}\\s*\\{[^}]*@apply([^;]*);`).exec(CSS);
    expect([name, rule?.[1].split(/\s+/).includes('rounded-full')]).toEqual([name, true]);
  }
});

// #285 — a field has the card's radius (Calm · Airy: rounded-lg, like the prototype's B2);
// a raised-fields pass had dropped it to rounded-md.
test('a field is rounded like a card', () => {
  const rule = /\.input-base\s*\{[^}]*@apply([^;]*);/.exec(CSS);
  expect(rule?.[1].split(/\s+/)).toContain('rounded-lg');
});

// #285 — with that radius the text sat in the curve: a field has its own, slightly taller,
// block padding (between inside-sm and inside-md).
test('a field has its own block padding', () => {
  const rule = /\.input-base\s*\{[^}]*@apply([^;]*);/.exec(CSS);
  expect(rule?.[1].split(/\s+/)).toContain('py-field-block');
});

// #285 — and the text sat in the left curve: a rounded-lg field pads its sides like a card
// (inside-lg). The <Select> brick's field is an input-base too (#293).
test('a field pads its sides clear of the curve', () => {
  const rule = /\.input-base\s*\{[^}]*@apply([^;]*);/.exec(CSS);
  expect(rule?.[1].split(/\s+/)).toContain('px-inside-lg');
});

// #285 — a pill pads its sides clear of the curve, like a field: the small size too.
test('every button size pads its sides like a field', () => {
  for (const name of ['btn-primary', 'btn-secondary', 'btn-danger', 'btn-sm']) {
    const rule = new RegExp(`\\.${name}\\s*\\{[^}]*@apply([^;]*);`).exec(CSS);
    expect([name, rule?.[1].split(/\s+/).includes('px-inside-lg')]).toEqual([name, true]);
  }
});

// #285 — the native select arrow sat against the edge and the native checkbox ignored the
// theme (grey in dark). Both are drawn by our CSS, on tokens.
const block = (selector: RegExp) => {
  const m = selector.exec(CSS);
  if (!m) return '';
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < CSS.length; i++) {
    if (CSS[i] === '{') depth += 1;
    if (CSS[i] === '}' && --depth === 0) return CSS.slice(m.index, i);
  }
  return '';
};

// #305 — no native <select> is left (selectDrift), so the rule that drew its chevron (#285) is
// gone: the <Select> brick draws its own, in the subtle text colour.
test('no rule styles a native select any more', () => {
  expect(block(/select\.input-base\s*\{/)).toBe('');
});

test('a checkbox is drawn on the tokens: field surface and edge, accent when checked', () => {
  const rule = block(/input\[type='checkbox'\]\s*\{/);
  expect(rule).toMatch(/appearance:\s*none/);
  expect(rule).toMatch(/var\(--surface-field\)/);
  expect(rule).toMatch(/var\(--border-field\)/);
  expect(block(/input\[type='checkbox'\]:checked[^{]*\{/)).toMatch(/var\(--accent-control\)/);
});

// #285 review: the tick and the dash take their colour from the token (a mask over it), so
// there is no colour written per theme, and the box takes the cell radius.
test('a checkbox mark is coloured by its token, the same rule in both themes', () => {
  expect(block(/input\[type='checkbox'\]\s*\{/)).toMatch(/border-radius:\s*var\(--radius-cell\)/);
  expect(block(/input\[type='checkbox'\]::before\s*\{/)).toMatch(/background-color:\s*var\(--text-on-accent-control\)/);
  expect(CSS).not.toMatch(/\.dark input\[type='checkbox'\]/);
  expect(CSS).not.toMatch(/stroke='(white|%23[0-9a-f]+)'/i);
});

test('a radio is drawn on the tokens too: a round field, the accent with a dot when checked', () => {
  const rule = block(/input\[type='radio'\]\s*\{/);
  expect(rule).toMatch(/appearance:\s*none/);
  expect(rule).toMatch(/var\(--surface-field\)/);
  expect(block(/input\[type='radio'\]:checked[^{]*\{/)).toMatch(/var\(--accent-control\)/);
});

// #285 — fields rest ABOVE their card like every control (not holes): the field surface, the
// field edge and the small lift shadow. Buttons rise too: the full ones cast a shadow tinted
// with their own colour, the secondary one a soft one, and they lift by a pixel on hover.
const applied = (name: string) => (new RegExp(`\\.${name}\\s*\\{[^}]*@apply([^;]*);`).exec(CSS)?.[1] ?? '').split(/\s+/);

test('a field rests above its card: field surface and edge, a lift shadow', () => {
  expect(applied('input-base')).toEqual(expect.arrayContaining(['bg-surface-field', 'border-border-field', 'shadow-rest']));
});

test('buttons rise: a tinted shadow for the full ones, a soft one for the secondary, a lift on hover', () => {
  expect(applied('btn-primary')).toEqual(expect.arrayContaining(['shadow-action', 'enabled:hover:-translate-y-px']));
  expect(applied('btn-danger')).toEqual(expect.arrayContaining(['shadow-action-danger', 'enabled:hover:-translate-y-px']));
  expect(applied('btn-secondary')).toEqual(expect.arrayContaining(['shadow-control', 'enabled:hover:-translate-y-px']));
});

// #323 (#299, after #298) — the app backdrop is painted once, by the <body>, with the page surface
// token; no alias utility for it (a page needn't repaint it).
test('the body paints the backdrop with the page surface, and nothing else is the backdrop', () => {
  const body = /\bbody\s*\{[^}]*@apply([^;]*);/.exec(CSS)?.[1].split(/\s+/) ?? [];
  expect(body).toContain('bg-surface');
  expect(CSS).not.toMatch(/@utility\s+bg-app\b/);
});

// #309 — two button heights (#287). A normal button is a field's height by construction: the
// field's block padding and a 1 px border (transparent), like input-base. The small size has its
// own named block padding (36 px), not just a smaller text.
const applies = (name: string) => new RegExp(`\\.${name}\\s*\\{[^}]*@apply([^;]*);`).exec(CSS)?.[1].split(/\s+/) ?? [];
test('a normal button is a field\'s height: the field\'s block padding and a 1 px border', () => {
  expect(applies('input-base')).toEqual(expect.arrayContaining(['py-field-block', 'border']));
  for (const name of ['btn-primary', 'btn-secondary', 'btn-danger']) {
    expect([name, applies(name)]).toEqual([name, expect.arrayContaining(['py-field-block', 'border', 'border-transparent'])]);
    expect([name, applies(name).includes('py-inside-sm')]).toEqual([name, false]);
  }
});

test('a small button has its own block padding', () => {
  expect(applies('btn-sm')).toEqual(expect.arrayContaining(['py-button-sm-block', 'text-sm']));
});

// #319 (#286) — a text area grows with its content, with no resize grip (it sat outside the
// rounded corner): 2 lines at least, 10 at most, then it scrolls. Each limit is the line height
// plus the field's block padding and its 1 px border, so it follows the field.
test('a text area grows with its content, 2 to 10 lines, with no grip', () => {
  const rule = block(/textarea\.input-base\s*\{/);
  expect(rule).toMatch(/field-sizing:\s*content/);
  expect(rule).toMatch(/resize:\s*none/);
  // Its limits are lines (lh, so they follow the text size) plus the field's own padding.
  expect(rule).toMatch(/min-height:[^;]*\b2lh\b/);
  expect(rule).toMatch(/max-height:[^;]*\b10lh\b/);
  expect(rule).toMatch(/var\(--spacing-field-block\)/);
  expect(rule).toMatch(/overflow-y:\s*auto/);
});

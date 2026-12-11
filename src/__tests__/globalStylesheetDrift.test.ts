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

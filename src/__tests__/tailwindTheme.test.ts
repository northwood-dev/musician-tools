/**
 * @jest-environment node
 */
import { readFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { compile } from 'tailwindcss';

// #278 — the contract of the tokens (ADR 0001), checked on Tailwind's real output: the app's
// stylesheet is compiled as the build compiles it, then asked for a few classes. Tailwind's
// default palette is gone (bg-gray-700, text-white generate nothing), only the semantic colours
// exist; the default spacing base stays, for sizes (w-4, h-10); the legitimate one-off values
// that used to be arbitrary `[...]` are named theme entries.
const SRC = join(__dirname, '..');
const TAILWIND = join(SRC, '../node_modules/tailwindcss/index.css');

let build: (candidates: string[]) => string;

beforeAll(async () => {
  const compiler = await compile(readFileSync(join(SRC, 'index.css'), 'utf8'), {
    base: SRC,
    loadStylesheet: async (id: string, base: string) => {
      const path = id === 'tailwindcss' ? TAILWIND : resolve(base, id);
      return { path, base: dirname(path), content: readFileSync(path, 'utf8') };
    },
  });
  build = candidates => compiler.build(candidates);
});

// The rule Tailwind generates for one class, or null when the class generates nothing.
function rule(className: string): string | null {
  const css = build([className]);
  const selector = `.${className.replace(/[:/.[\]()]/g, m => `\\${m}`)} {`;
  const start = css.indexOf(selector);
  return start === -1 ? null : css.slice(start, css.indexOf('}', start) + 1);
}

test('the default palette is gone: a raw colour generates nothing', () => {
  for (const raw of ['bg-gray-700', 'text-white', 'bg-black/50', 'border-brand-500', 'text-primary-600', 'bg-red-500', 'from-purple-50', 'ring-blue-200', 'text-slate-900']) {
    expect([raw, rule(raw)]).toEqual([raw, null]);
  }
});

test('the semantic colours still generate, from the tokens', () => {
  expect(rule('bg-surface-raised')).toContain('var(--surface-raised)');
  expect(rule('text-text-muted')).toContain('var(--text-muted)');
  expect(rule('border-border')).toContain('var(--border)');
  expect(rule('bg-accent/50')).toContain('--accent');
  // Keywords are not palette colours: they stay.
  expect(rule('bg-transparent')).not.toBeNull();
  expect(rule('text-current')).not.toBeNull();
});

test('a bare border takes the border token, never a palette colour', () => {
  const css = build([]);
  expect(css).not.toMatch(/--color-(gray|brand|primary)-/);
  expect(css).toMatch(/border-color:\s*var\(--border\)/);
});

test('the spacing base stays for sizes; padding, margin and gap are held to the intent scale by zoneDrift', () => {
  expect(rule('w-4')).toContain('var(--spacing)');
  expect(rule('h-10')).toContain('var(--spacing)');
  expect(rule('p-inside-md')).toContain('var(--spacing-inside-md)');
  expect(rule('gap-section')).toContain('var(--section)');
});

test('the unused shadows are gone', () => {
  expect(rule('shadow-card')).toBeNull();
  expect(rule('shadow-elevated')).toBeNull();
  expect(rule('shadow-raised')).not.toBeNull();
});

test('the former arbitrary values are named theme entries', () => {
  expect(rule('min-h-tap-target')).toContain('var(--spacing-tap-target)');
  expect(rule('max-h-table-pane')).toContain('var(--max-height-table-pane)');
  expect(rule('w-dialog-sm')).toContain('var(--width-dialog-sm)');
  expect(rule('w-dialog-md')).toContain('var(--width-dialog-md)');
  expect(rule('text-2xs')).toContain('var(--text-2xs)');
  expect(rule('grid-cols-short-long-action')).toContain('var(--grid-template-columns-short-long-action)');
  const vars = build(['max-h-table-pane', 'w-dialog-sm', 'w-dialog-md', 'text-2xs', 'grid-cols-short-long-action']);
  expect(vars).toMatch(/--max-height-table-pane:\s*65vh/);
  expect(vars).toMatch(/--width-dialog-sm:\s*min\(24rem, calc\(100vw - 2rem\)\)/);
  expect(vars).toMatch(/--width-dialog-md:\s*min\(28rem, calc\(100vw - 2rem\)\)/);
  expect(vars).toMatch(/--text-2xs:\s*0\.625rem/);
  expect(vars).toMatch(/--grid-template-columns-short-long-action:\s*1fr 2fr auto/);
});

test('the radius and shadow scales are closed: only our steps generate (#267)', () => {
  for (const off of ['rounded', 'shadow', 'rounded-xs', 'rounded-xl', 'rounded-2xl', 'rounded-t-xl', 'shadow-2xs', 'shadow-xs', 'shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl']) {
    expect([off, rule(off)]).toEqual([off, null]);
  }
  expect(rule('rounded-sm')).toContain('var(--radius-sm)');
  expect(rule('rounded-md')).toContain('var(--radius-md)');
  expect(rule('rounded-lg')).toContain('var(--radius-lg)');
  expect(rule('rounded-cell')).toContain('var(--radius-cell)');
  expect(rule('rounded-full')).not.toBeNull();
  expect(rule('rounded-none')).not.toBeNull();
  // The shadow's value is the token's (#282: the Calm · Airy values), not a fixed literal here.
  expect(rule('shadow-raised')).toContain('0 12px 32px -16px');
  expect(rule('shadow-overlay')).toContain('0 24px 56px -16px');
  expect(rule('shadow-none')).not.toBeNull();
});

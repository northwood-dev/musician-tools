import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #269 — the token sheet (ADR 0001). Two tiers: a private palette of raw colours, and the
// public semantic tokens, the only names Tailwind and components see. Every semantic colour
// has a light and a dark value, given once with light-dark() and built from the palette only.
const SRC = join(__dirname, '..');
const SHEET = readFileSync(join(SRC, 'styles/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// The declarations of every block opened by `selector {`, nested blocks included.
function blocks(css: string, selector: RegExp): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(selector)) {
    let depth = 0;
    const start = (m.index ?? 0) + m[0].length;
    for (let i = start - 1; i < css.length; i++) {
      if (css[i] === '{') depth += 1;
      if (css[i] === '}' && --depth === 0) { out.push(css.slice(start, i)); break; }
    }
  }
  return out;
}
const declarations = (css: string) => [...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => ({ name: m[1], value: m[2].trim() }));

const rootDecls = blocks(SHEET, /:root\s*\{/g).flatMap(declarations);
const palette = rootDecls.filter(d => d.name.startsWith('--palette-'));
const semantic = rootDecls.filter(d => !d.name.startsWith('--palette-'));
const theme = blocks(SHEET, /@theme(\s+(inline|static))*\s*\{/g).flatMap(declarations);
const RAW_COLOUR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch)\(/i;

// A colour from the palette: var(--palette-x), or the same with an alpha through color-mix.
const FROM_PALETTE = /^(var\(--palette-[\w-]+\)|color-mix\(in srgb, var\(--palette-[\w-]+\) \d+%, transparent\))$/;
function lightDark(value: string): [string, string] | null {
  const m = /^light-dark\((.*)\)$/.exec(value);
  if (!m) return null;
  let depth = 0;
  for (let i = 0; i < m[1].length; i++) {
    if (m[1][i] === '(') depth += 1;
    if (m[1][i] === ')') depth -= 1;
    if (m[1][i] === ',' && depth === 0) return [m[1].slice(0, i).trim(), m[1].slice(i + 1).trim()];
  }
  return null;
}

test('the sheet has a palette and semantic colours', () => {
  expect(palette.length).toBeGreaterThan(20);
  expect(semantic.filter(d => d.value.startsWith('light-dark(')).length).toBeGreaterThan(10);
});

test('every palette entry is a raw colour, and only the palette holds raw colours', () => {
  for (const d of palette) expect([d.name, RAW_COLOUR.test(d.value) || /^(white|black|transparent)$/.test(d.value)]).toEqual([d.name, true]);
  expect(semantic.filter(d => RAW_COLOUR.test(d.value)).map(d => d.name)).toEqual([]);
  expect(theme.filter(d => d.name.startsWith('--color-') && RAW_COLOUR.test(d.value)).map(d => d.name)).toEqual([]);
});

test('every semantic colour has a light and a dark value, both from the palette', () => {
  const colours = semantic.filter(d => /light-dark|--palette-/.test(d.value));
  const wrong = colours.filter(d => {
    const pair = lightDark(d.value);
    return !pair || !pair.every(v => FROM_PALETTE.test(v));
  });
  expect(wrong.map(d => `${d.name}: ${d.value}`)).toEqual([]);
});

test('Tailwind sees semantic names only: its theme never points at the palette', () => {
  expect(theme.filter(d => d.value.includes('--palette-')).map(d => d.name)).toEqual([]);
  const semanticNames = new Set(semantic.map(d => d.name));
  const unknown = theme.flatMap(d => [...d.value.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1])).filter(n => !semanticNames.has(n));
  expect(unknown).toEqual([]);
});

test('the intent spacings, radii, shadows and the tap target are in the theme', () => {
  const names = theme.map(d => d.name);
  for (const step of ['xs', 'sm', 'md', 'lg', 'xl']) {
    expect(names).toContain(`--spacing-inside-${step}`);
    expect(names).toContain(`--spacing-between-${step}`);
  }
  expect(names).toEqual(expect.arrayContaining(['--spacing-section', '--spacing-gutter', '--spacing-tap-target', '--radius-sm', '--radius-md', '--radius-lg', '--shadow-raised', '--shadow-overlay']));
});

test('the section and gutter spacings change with the screen, at the root', () => {
  const responsive = blocks(SHEET, /@media[^{]+\{/g).join('\n');
  expect(responsive).toMatch(/--section\s*:/);
  expect(responsive).toMatch(/--gutter\s*:/);
});

test('no component reads the private palette', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
  const readers = files(SRC).filter(f => relative(SRC, f) !== 'styles/tokens.css' && readFileSync(f, 'utf8').includes('--palette-'));
  expect(readers.map(f => relative(SRC, f))).toEqual([]);
});

// #281 — phase B: the backdrop is plain, its three stops are the page surface in both themes.
test('the app backdrop is plain: its three stops are the page surface', () => {
  const value = (name: string) => semantic.find(d => d.name === name)?.value;
  for (const stop of ['--backdrop-from', '--backdrop-via', '--backdrop-to']) expect([stop, value(stop)]).toEqual([stop, value('--surface')]);
});

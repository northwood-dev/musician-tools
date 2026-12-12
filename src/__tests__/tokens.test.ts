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
  // The one other source: sizes Radix measures at run time, named in the theme rather than written
  // arbitrary: a <Select>'s list as wide as its field (#293), the header's ☰ menu as wide as the
  // header (#316), "+ Add filter" as wide as its button (#315).
  const RUNTIME = new Set(['--radix-select-trigger-width', '--radix-popper-anchor-width', '--radix-popover-trigger-width']);
  const unknown = theme.flatMap(d => [...d.value.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1])).filter(n => !semanticNames.has(n) && !RUNTIME.has(n));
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

// Every source file (ts, tsx, css), tests left out.
const sourceFiles = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
  return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});

test('no component reads the private palette', () => {
  const readers = sourceFiles(SRC).filter(f => relative(SRC, f) !== 'styles/tokens.css' && readFileSync(f, 'utf8').includes('--palette-'));
  expect(readers.map(f => relative(SRC, f))).toEqual([]);
});


// #285 review — text that carries meaning reads at AA (4.5:1) on the surfaces it sits on, in
// both themes: the cards and the nested cards. Contrast computed from the palette's hex values.
describe('readable text', () => {
  const hex = (name: string) => palette.find(d => d.name === name)?.value ?? '';
  const resolve = (value: string) => hex(/var\((--palette-[\w-]+)\)/.exec(value)?.[1] ?? '');
  const pair = (token: string) => lightDark(semantic.find(d => d.name === token)!.value)!.map(resolve) as [string, string];
  const luminance = (value: string) => {
    // #fff → #ffffff
    const h = value.length === 4 ? `#${[...value.slice(1)].map(c => c + c).join('')}` : value;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  test.each(['--text', '--text-muted', '--text-subtle'])('%s reads at AA on cards and nested cards', token => {
    const [light, dark] = pair(token);
    for (const surface of ['--surface-raised', '--surface-nested']) {
      const [lightBg, darkBg] = pair(surface);
      expect([token, surface, 'light', contrast(light, lightBg) >= 4.5]).toEqual([token, surface, 'light', true]);
      expect([token, surface, 'dark', contrast(dark, darkBg) >= 4.5]).toEqual([token, surface, 'dark', true]);
    }
  });
});

// #297, #298 — retired token names. The small resting shadow and its outline are named after
// what they are (`rest`), not after the nested card they were first made for; the nested card's
// dark palette entries follow its tone (`ink-nested`); the backdrop's three gradient stops, which
// only copied the page surface since phase B (#281), are gone (the <body> paints the page
// surface, #299, globalStylesheetDrift). A retired name used in a component would generate no style
// and fail silently, so the source is checked too, not only the stylesheet.
const RETIRED = /\b(shadow-nested|border-nested|ink-inset|backdrop-(from|via|to))\b/;

test('the retired names are recognised (probe)', () => {
  for (const intruder of ['ring-border-nested', 'shadow-nested', 'var(--palette-ink-inset-edge)', 'var(--backdrop-via)']) expect([intruder, RETIRED.test(intruder)]).toEqual([intruder, true]);
  for (const current of ['shadow-rest', 'border-rest', 'bg-surface-nested', 'tone="nested"', '--palette-ink-nested', 'backdrop-blur-md']) expect([current, RETIRED.test(current)]).toEqual([current, false]);
});

test('the renamed tokens exist; no retired name is left in the stylesheet or the source', () => {
  const names = [...rootDecls, ...theme].map(d => d.name);
  expect(names).toEqual(expect.arrayContaining(['--shadow-rest', '--border-rest', '--color-border-rest', '--palette-ink-nested', '--palette-ink-nested-edge']));
  expect(names.filter(n => RETIRED.test(n))).toEqual([]);
  expect(sourceFiles(SRC).filter(f => RETIRED.test(readFileSync(f, 'utf8'))).map(f => relative(SRC, f))).toEqual([]);
});

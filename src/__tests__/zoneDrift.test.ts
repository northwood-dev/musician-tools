import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// The app-wide token drift guard (ADR 0001, #273–#278): every source file uses only tokens and
// bricks. In its class names: no `dark:` (light and dark come with the tokens), no raw palette
// colour (gray-700, white, brand-500…), no spacing from Tailwind's default scale (p-4, mt-6):
// padding, margin and gap use the intent scale (inside-*, between-*, section, gutter), `0` and
// `auto` stay; and no arbitrary value (min-h-[44px], text-[10px], w-(--x), [mask-type:alpha]):
// a legitimate one becomes a named theme entry (tokens.css). Sizes from the default spacing
// base (w-4, h-10, max-w-xs) are not spacing and stay allowed. Arbitrary variants
// (min-[360px]:, has-[…]:) are not values: they stay. Tailwind's default palette is also gone
// from the theme (tailwindTheme.test.ts), so a raw colour that slipped past would generate
// nothing. It covers every .ts/.tsx file under src/ but the tests (a test may hold raw classes
// on purpose, e.g. cn()'s merge tests).
const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const PALETTE = /^(gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand|primary)-\d+$|^(white|black)$/;
const COLOUR = /^(bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|from|via|to|fill|stroke|placeholder|accent|caret|decoration|divide)-(.+?)(\/\d+)?$/;
// A utility whose value is arbitrary: `name-[…]`, Tailwind 4's `name-(--x)`, or an arbitrary
// property `[prop:value]`.
const ARBITRARY = /^-?[a-z][a-z0-9-]*-(\[|\(--)|^\[[a-z-]+:/;
const SPACING = /^-?(p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)-([1-9]\d*(\.\d+)?|0\.\d+|px)$/;

function lastPart(className: string): string {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < className.length; i++) {
    if ('[('.includes(className[i])) depth += 1;
    if ('])'.includes(className[i])) depth -= 1;
    if (className[i] === ':' && depth === 0) start = i + 1;
  }
  return className.slice(start);
}

export function offenders(source: string): string[] {
  const out: string[] = [];
  for (const raw of source.split(/[\s'"`{}()<>,;=]+/)) {
    if (!/^[!a-z@[-]/.test(raw) || !raw.includes('-')) continue;
    const parts = raw.replace(/^!|!$/g, '').split(':');
    const utility = parts.pop()!;
    if (parts.includes('dark')) out.push(`${raw}: a dark: variant (light and dark come with the tokens)`);
    const colour = COLOUR.exec(utility);
    if (colour && PALETTE.test(colour[2])) out.push(`${raw}: a raw palette colour (use a semantic token)`);
    if (SPACING.test(utility)) out.push(`${raw}: a spacing off the intent scale (inside-*, between-*, section, gutter)`);
  }
  // Arbitrary values hold brackets, parentheses and commas: split on blanks and quotes only, and
  // take the utility after the last variant (a `:` outside brackets: has-[>a:hover]:p-0).
  for (const raw of source.split(/[\s'"`]+/)) {
    if (ARBITRARY.test(lastPart(raw.replace(/^!|!$/g, '')))) out.push(`${raw}: an arbitrary value (name it in the theme, tokens.css)`);
  }
  return out;
}

test('the guard catches what it should (probe)', () => {
  expect(offenders('<div className="bg-surface-raised text-text-muted p-inside-md gap-between-sm px-gutter">')).toEqual([]);
  expect(offenders('className="dark:bg-surface"')).toHaveLength(1);
  expect(offenders('className="hover:bg-gray-200 text-white border-brand-500/40 bg-black/50"')).toHaveLength(4);
  expect(offenders('className="px-3 mb-2 space-y-4 -mt-1 gap-[10px] p-px"')).toHaveLength(6);
  expect(offenders('className="p-0 first:mt-0 m-auto -mx-between-xs"')).toEqual([]); // 0 and auto stay
  expect(offenders('className="p-0.5 mt-10"')).toHaveLength(2);
  expect(offenders('className="min-h-[44px] sm:grid-cols-[1fr_2fr_auto] text-[10px] z-[25] -top-[3px] [mask-type:alpha]"')).toHaveLength(6);
  expect(offenders("const WIDTH = 'w-[min(24rem,calc(100vw-2rem))]'; className=\"max-h-[65vh] bg-(--accent) md:w-(--x)\"")).toHaveLength(4);
  // Arbitrary variants are not values; regular expressions in code are not classes.
  expect(offenders('className="min-[360px]:block has-[>[data-toggle]:hover]:bg-surface-hover [&>li]:p-inside-sm"')).toEqual([]);
  expect(offenders("/^(\\/intl-[a-z-]+)?$/; /(-[a-z]{2})?/; /(--[\\w-]+)\\s*:/; /^[0-9a-f]{8}-[0-9a-f]{4}$/")).toEqual([]);
  expect(offenders("navigate('/my-heatmap'); const to = 'to-do'; className=\"w-4 h-10 max-w-3xl text-sm\"")).toEqual([]);
});

const FILES = sourceFiles(SRC).map(file => relative(SRC, file)).sort();

test('the guard covers the source tree (sanity)', () => {
  expect(FILES).toEqual(expect.arrayContaining(['App.tsx', 'components/Notice.tsx', 'pages/Songs.tsx', 'styles/Tokens.stories.tsx']));
  expect(FILES.some(file => /\.test\.|__tests__/.test(file))).toBe(false);
});

test.each(FILES)('%s uses only tokens', (file) => {
  expect(offenders(readFileSync(join(SRC, file), 'utf8'))).toEqual([]);
});

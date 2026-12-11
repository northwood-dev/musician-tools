import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #273–#277 token drift guard (ADR 0001): every source file uses only tokens and bricks. In
// its class names: no `dark:` (light and dark come with the tokens), no raw palette colour
// (gray-700, white, brand-500…), and no spacing from Tailwind's default scale or an arbitrary
// value (p-4, mt-6, gap-[10px]): padding, margin and gap use the intent scale (inside-*,
// between-*, section, gutter); `0` and `auto` stay. Sizes (w-4, h-10, max-w-…) are not
// spacing and stay allowed here. The migration went zone by zone (#273–#277); since #277 it
// covers every .ts/.tsx file under src/ but the tests (a test may hold raw classes on purpose,
// e.g. cn()'s merge tests).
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
const SPACING = /^-?(p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)-([1-9]\d*(\.\d+)?|0\.\d+|px|\[[^\]]+\])$/;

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
  return out;
}

test('the guard catches what it should (probe)', () => {
  expect(offenders('<div className="bg-surface-raised text-text-muted p-inside-md gap-between-sm px-gutter">')).toEqual([]);
  expect(offenders('className="dark:bg-surface"')).toHaveLength(1);
  expect(offenders('className="hover:bg-gray-200 text-white border-brand-500/40 bg-black/50"')).toHaveLength(4);
  expect(offenders('className="px-3 mb-2 space-y-4 -mt-1 gap-[10px] p-px"')).toHaveLength(6);
  expect(offenders('className="p-0 first:mt-0 m-auto -mx-between-xs"')).toEqual([]); // 0 and auto stay
  expect(offenders('className="p-0.5 mt-10"')).toHaveLength(2);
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

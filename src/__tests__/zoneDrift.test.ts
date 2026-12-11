import { classOffences, isArbitrary, parseClass, readSource, sourceFiles } from '../test/driftGuard';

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
// on purpose, e.g. cn()'s merge tests). Radii, shadows and type are held to the closed scales.
// The helpers (files, tokenizer, regexes) are shared with the other guards: src/test/driftGuard.ts.

// A string literal (quotes or backticks, one line) whose words all look like classes: where a
// bare `rounded` or `shadow` is a class, not a word of code or prose.
const LITERAL = /(['"`])((?:(?!\1)[^\\\n])*)\1/g;
const CLASS_LIKE = /^[a-z0-9!@:[\]()&>_./%#*-]+$/;

export function offenders(source: string): string[] {
  const out: string[] = [];
  for (const raw of source.split(/[\s'"`{}()<>,;=]+/)) {
    if (!/^[!a-z@[-]/.test(raw) || !raw.includes('-')) continue;
    out.push(...classOffences(raw, 'default-steps'));
  }
  // Arbitrary values hold brackets, parentheses and commas: split on blanks and quotes only.
  for (const raw of source.split(/[\s'"`]+/)) {
    if (isArbitrary(raw)) out.push(`${raw}: an arbitrary value (name it in the theme, tokens.css)`);
  }
  // The one-word classes off a closed scale: a bare `rounded` or `shadow`, in a class string.
  for (const [, , literal] of source.matchAll(LITERAL)) {
    const words = literal.trim().split(/\s+/);
    if (!words.every(word => CLASS_LIKE.test(word))) continue;
    for (const raw of words) if (/^(rounded|shadow)$/.test(parseClass(raw).utility)) out.push(...classOffences(raw, 'default-steps'));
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

test('the guard holds the closed scales: radius, shadow, type (probe)', () => {
  expect(offenders('className="rounded-sm rounded-md rounded-lg rounded-full rounded-t-lg shadow-raised shadow-overlay shadow-none"')).toEqual([]);
  expect(offenders('className="text-xs text-3xl text-2xs font-normal font-medium font-semibold"')).toEqual([]);
  expect(offenders('className="rounded-xl rounded-2xl rounded-xs rounded-b-xl rounded-t"')).toHaveLength(5);
  expect(offenders('className="shadow-xs shadow-sm hover:shadow-lg shadow-xl shadow-md"')).toHaveLength(5);
  expect(offenders('className="font-bold font-extrabold font-light text-4xl sm:text-5xl"')).toHaveLength(5);
  // A bare `rounded` or `shadow` in a class string; the same word in code or prose is not a class.
  expect(offenders('className="w-4 rounded bg-control"; const c = cn(\'p-0\', \'hover:shadow\');')).toHaveLength(2);
  expect(offenders('const rounded = Math.round(x); // a radius and a shadow from the tokens')).toEqual([]);
});

const FILES = sourceFiles();

test('the guard covers the source tree (sanity)', () => {
  expect(FILES).toEqual(expect.arrayContaining(['App.tsx', 'components/Notice.tsx', 'pages/Songs.tsx', 'styles/Tokens.stories.tsx']));
  expect(FILES.some(file => /\.test\.|__tests__/.test(file))).toBe(false);
});

test.each(FILES)('%s uses only tokens', (file) => {
  expect(offenders(readSource(file))).toEqual([]);
});

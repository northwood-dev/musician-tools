import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// What the drift guards (src/__tests__/*Drift.test.ts) share: the files they scan, and how a
// class is read and judged. Not a test file, so jest doesn't run it; src/test is not a Tailwind
// source either (index.css), so the sample classes here never reach the CSS.

export const SRC = join(__dirname, '..');

// Every .ts / .tsx source file under src/, as a path relative to it, sorted. Tests are not the
// app (a test may hold raw classes on purpose); stories are, since they show the bricks as the
// app uses them.
export function sourceFiles(): string[] {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : walk(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
  return walk(SRC).map(file => relative(SRC, file)).sort();
}

export const readSource = (file: string) => readFileSync(join(SRC, file), 'utf8');

// Every `file:line` whose line passes `test`, outside the `owners` (the bricks themselves).
export function linesWith(test: (line: string) => boolean, owners: string[] = []): string[] {
  return sourceFiles().filter(file => !owners.includes(file)).flatMap(file =>
    readSource(file).split('\n').flatMap((line, i) => (test(line) ? [`${file}:${i + 1}`] : [])));
}

// A raw colour of Tailwind's default palette (or of the old brand / primary scales).
export const PALETTE = /^(gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand|primary)-\d+$|^(white|black)$/;
// A utility that takes a colour, and the value it takes (with an optional /alpha).
export const COLOUR = /^(bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|from|via|to|fill|stroke|placeholder|accent|caret|decoration|divide|shadow)-(.+?)(\/\d+)?$/;
// A padding, margin or gap utility, and its value.
export const SPACING = /^-?(p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)-(.+)$/;
// The intent scale a spacing value must be on (and 0, auto).
export const SPACING_SCALE = /^((inside|between)-(xs|sm|md|lg|xl)|section|gutter|header|header-offset|tap-target|field-block|button-sm-block|0|auto)$/;
// A step of Tailwind's default spacing scale (4, 0.5, px): the values a spacing must not take.
export const DEFAULT_SPACING_STEP = /^([1-9]\d*(\.\d+)?|0\.\d+|px)$/;
// A utility whose value is arbitrary: `name-[…]`, Tailwind 4's `name-(--x)`, or an arbitrary
// property `[prop:value]`.
export const ARBITRARY = /^-?[a-z][a-z0-9-]*-(\[|\(--)|^\[[a-z-]+:/;
// The closed scales (#267, widened in phase B #280): radius sm, md, lg, full (and the named
// cell); shadows raised, overlay, rest, control, action, action-danger; type xs to 3xl
// (and the named 2xs) in normal, medium or semibold. Tailwind's other default steps are refused:
// a bare `rounded` or `shadow`, rounded-xs / -xl / -2xl (sides too), shadow-xs / -sm / -lg…,
// font-bold, text-4xl and up.
export const OFF_SCALE: [RegExp, string][] = [
  [/^rounded(-[trblse]{1,2})?(-(xs|xl|[2-4]xl))?$/, 'a radius off the scale (rounded-sm, -md, -lg, -full, -cell)'],
  [/^shadow(-(2xs|xs|sm|md|lg|xl|2xl))?$/, 'a shadow off the scale (shadow-raised, -overlay, -nested, -control, -action, -action-danger)'],
  [/^font-(thin|extralight|light|bold|extrabold|black)$/, 'a font weight off the scale (normal, medium, semibold)'],
  [/^text-([4-9]xl)$/, 'a text size off the scale (xs to 3xl)'],
];

// The class tokenizer: a class's variants and its utility, split on the `:` outside brackets
// (has-[>a:hover]:p-0 is one variant, then p-0). A leading or trailing `!` is dropped.
export function parseClass(raw: string): { variants: string[]; utility: string } {
  const name = raw.replace(/^!|!$/g, '');
  const variants: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < name.length; i++) {
    if ('[('.includes(name[i])) depth += 1;
    if ('])'.includes(name[i])) depth -= 1;
    if (name[i] === ':' && depth <= 0) { variants.push(name.slice(start, i)); start = i + 1; }
  }
  return { variants, utility: name.slice(start) };
}

// What is wrong with one class (nothing when it is fine): a `dark:` variant, a raw palette
// colour, a spacing off the intent scale, a step off a closed scale. Arbitrary values are
// judged apart (isArbitrary), as a source file must be split differently to read them whole.
// `spacing`: in a stylesheet's @apply every word is a class, so a spacing must be ON the
// intent scale ('scale'); in a source file, words of code look like margins (`'my-heatmap'`),
// so only Tailwind's default steps are refused there ('default-steps'), which no such word takes.
export function classOffences(raw: string, spacing: 'scale' | 'default-steps'): string[] {
  const { variants, utility } = parseClass(raw);
  const out: string[] = [];
  if (variants.includes('dark')) out.push('a dark: variant (light and dark come with the tokens)');
  const colour = COLOUR.exec(utility);
  if (colour && PALETTE.test(colour[2])) out.push('a raw palette colour (use a semantic token)');
  // An arbitrary spacing (p-[3px], p-(--x)) is reported once, as arbitrary (isArbitrary).
  const value = ARBITRARY.test(utility) ? undefined : SPACING.exec(utility)?.[2];
  if (value !== undefined && (spacing === 'scale' ? !SPACING_SCALE.test(value) : DEFAULT_SPACING_STEP.test(value))) {
    out.push('a spacing off the intent scale (inside-*, between-*, section, gutter)');
  }
  for (const [step, what] of OFF_SCALE) if (step.test(utility)) out.push(what);
  return out.map(what => `${raw}: ${what}`);
}

export const isArbitrary = (raw: string) => ARBITRARY.test(parseClass(raw).utility);

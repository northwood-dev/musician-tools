import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #159 drift guard: chips and tags come from the chip block (Chip.tsx). A hand-written
// pill (`rounded-full px-3 py-1`), an amber tag (`bg-amber-100`) or a count badge
// (`rounded-full bg-brand-500 text-xs`, #190 review) elsewhere fails here — in the raw
// classes they had before the tokens, and in the token classes of the block since #277.
const SRC = join(__dirname, '..');
const OWNER = 'components/Chip.tsx';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function chipCopies(line: string): string[] {
  const out: string[] = [];
  if (/\brounded-full\b/.test(line) && /\bpx-(3|inside-md)\b/.test(line) && /\bpy-(1|inside-xs)\b/.test(line)) out.push('a hand-written chip');
  if (/\bbg-amber-100\b/.test(line) || (/\bbg-warning-soft(?![\w-])/.test(line) && /\btext-xs\b/.test(line))) out.push('a hand-written tag');
  if (/\brounded-full\b/.test(line) && /\bbg-(brand-500|accent-control)\b/.test(line) && /\btext-xs\b/.test(line)) out.push('a hand-written count badge');
  if (/\brounded-md\b/.test(line) && /\bbg-blue-100\b/.test(line)) out.push('a hand-written link chip');
  return out;
}

test('no chip or tag is written by hand outside the chip block', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    const rel = relative(SRC, file);
    if (rel === OWNER) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      for (const what of chipCopies(line)) offenders.push(`${rel}:${i + 1} — ${what}`);
    });
  }
  expect(offenders).toEqual([]);
});

test('the chip rule catches the copies, raw or in tokens (probe)', () => {
  expect(chipCopies('className="inline-flex rounded-full px-3 py-1 bg-brand-500"')).toEqual(['a hand-written chip']);
  expect(chipCopies('className="inline-flex rounded-full px-inside-md py-inside-xs bg-accent"')).toEqual(['a hand-written chip']);
  expect(chipCopies('className="rounded px-1.5 text-xs bg-amber-100 text-amber-800"')).toEqual(['a hand-written tag']);
  expect(chipCopies('className="rounded px-inside-sm text-xs bg-warning-soft text-warning-soft-text"')).toEqual(['a hand-written tag']);
  expect(chipCopies('className="rounded-full bg-brand-500 px-1.5 text-xs text-white"')).toEqual(['a hand-written count badge']);
  expect(chipCopies('className="rounded-full bg-accent-control px-inside-sm text-xs text-text-on-accent-control"')).toEqual(['a hand-written count badge']);
  expect(chipCopies('className="rounded-lg border border-warning-soft-border bg-warning-soft px-inside-lg text-sm"')).toEqual([]); // a Notice-like box
});

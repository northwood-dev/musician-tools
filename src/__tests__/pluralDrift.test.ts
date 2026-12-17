import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #353 drift guard: a counted word takes its form from plural() (utils/plural.ts), never from
// a choice written by hand, and never shows as "song(s)". Refused in the front's source:
//   - a count compared to 1 (=== 1, !== 1, > 1, <= 1, >= 2, < 2) choosing between two strings:
//     `n === 1 ? 'song' : 'songs'`, `n > 1 ? 'ies' : 'y'`, `n === 1 ? '' : 's'`;
//   - a word followed by "(s)" inside a string: "song(s)".
// Read line by line, comments left out. A unit is not a plural: "Duration (s)" has a space.
// A comparison to 0 is not a plural either (`failed > 0 ? 'recap-alert' : …`).
const SRC = join(__dirname, '..');

const STRING = String.raw`(['"\`])[^'"\`\n]*\1`;
const COUNT_CHOICE = new RegExp(String.raw`(?:[!=]==?\s*1|>\s*1|<=\s*1|>=\s*2|<\s*2)\s*\?\s*${STRING}\s*:\s*${STRING}`);
// The string literals of a line, read left to right, so that the text between two strings
// (`f('a', s); g(s) : ''`) is never taken for one.
const LITERALS = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const hasWordS = (code: string) => (code.match(LITERALS) ?? []).some(literal => /[A-Za-z]\(s\)/.test(literal));

const withoutComment = (line: string) => (/^\s*(\/\/|\*|\/\*)/.test(line) ? '' : line.replace(/\s\/\/.*$/, ''));

export function offences(line: string): string[] {
  const code = withoutComment(line);
  const out: string[] = [];
  if (COUNT_CHOICE.test(code)) out.push('a plural chosen by hand (use plural())');
  if (hasWordS(code)) out.push('a "(s)" plural in a string (use plural())');
  return out;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.(test|stories)\.tsx?$/.test(name) ? [path] : [];
  });
}

test('the guard catches what it should (probe)', () => {
  // Refused: the shapes the app used before #353.
  expect(offences("const s = `${n} song${n === 1 ? '' : 's'}`;")).toHaveLength(1);
  expect(offences("{count} {count === 1 ? 'song' : 'songs'}")).toHaveLength(1);
  expect(offences("`${n} entr${n > 1 ? 'ies' : 'y'} deleted`")).toHaveLength(1);
  expect(offences("${n !== 1 ? \"were\" : \"was\"}")).toHaveLength(1);
  expect(offences("n >= 2 ? 'these songs' : 'this song'")).toHaveLength(1);
  expect(offences('<BulkActionBar count={n} noun="song(s)">')).toHaveLength(1);
  expect(offences("title=\"Delete song(s)\"")).toHaveLength(1);
  // Let through: plural() itself, comparisons to 0, units, and comments.
  expect(offences("`${n} ${plural(n, 'song')}`")).toEqual([]);
  expect(offences("key={failed > 0 ? 'recap-alert' : 'recap-status'}")).toEqual([]);
  expect(offences("list.length === 0 ? 'Type a name' : 'Already selected'")).toEqual([]);
  expect(offences('<Field label="Duration (s)" />')).toEqual([]);
  expect(offences("// Only http(s) links reach the bar; n === 1 ? 'a' : 'b'")).toEqual([]);
  expect(offences("const x = 1; // was n === 1 ? 'song' : 'songs'")).toEqual([]);
  // Code between two strings is not a string (#357: CatalogAdmin's duration field).
  expect(offences("setField('durationSeconds', s); setText(s != null ? format(s) : '');")).toEqual([]);
});

test('no counted word is pluralised by hand in the front (#353: use plural())', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      for (const what of offences(line)) offenders.push(`${relative(SRC, file)}:${i + 1} — ${what}`);
    });
  }
  expect(offenders).toEqual([]);
});

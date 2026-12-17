import { readSource, sourceFiles } from '../test/driftGuard';

// #353 drift guard: a counted word takes its form from plural() (utils/plural.ts), never from
// a choice written by hand, and never shows as "song(s)". Refused in every source file the other
// guards scan (driftGuard.ts: the app and its stories, not the tests):
//   - a count compared to 1 choosing between two strings, on one line or across several:
//     `n === 1 ? 'song' : 'songs'`, `(n === 1) ? …`, `1 === n ? …`, `n > 1 ? 'ies' : 'y'`,
//     `n >= 2 ? …`, `n === 1 ? '' : 's'`;
//   - a count compared to 1 adding a string: `n !== 1 && 's'`;
//   - a word followed by "(s)" inside a string: "song(s)" ("http(s)" is a scheme, not a plural).
// Comments are left out. A comparison to 0 is not a plural (`failed > 0 ? 'recap-alert' : …`),
// nor is a unit with a space ("Duration (s)").
// A choice that is not a plural but compares to 1 (`page === 1 ? 'first' : 'next'`) is refused
// too: a guard can't tell them apart. Say what is meant instead (`isFirstPage ? …`).
// Not seen: a branch that is a variable or JSX (`n === 1 ? noun : other`): matching any
// expression there would catch every condition in the app.

// The source with its comments blanked (newlines kept, so a match keeps its line), strings
// untouched: a "//" inside 'http://…' is not a comment.
function withoutComments(source: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += source[++i] ?? ''; continue; }
      if (c === quote || (c === '\n' && quote !== '`')) quote = null;
    } else if (c === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const block = source.slice(i, end === -1 ? source.length : end + 2);
      out += block.replace(/[^\n]/g, ' ');
      i += block.length - 1;
    } else {
      if (c === '\'' || c === '"' || c === '`') quote = c;
      out += c;
    }
  }
  return out;
}

const STRING = String.raw`(?:'[^'\n]*'|"[^"\n]*"|\`[^\`\n]*\`)`;
const COUNT_IS_ONE = String.raw`(?:[!=]==?\s*1\b|>\s*1\b|<=\s*1\b|>=\s*2\b|<\s*2\b)\s*\)?`;
const ONE_IS_COUNT = String.raw`\b1\s*[!=]==?\s*[\w$.]+(?:\.length)?\s*\)?`;
const HAND_WRITTEN: RegExp[] = [
  new RegExp(String.raw`(?:${COUNT_IS_ONE}|${ONE_IS_COUNT})\s*\?\s*${STRING}\s*:\s*${STRING}`, 'g'),
  new RegExp(String.raw`(?:${COUNT_IS_ONE}|${ONE_IS_COUNT})\s*&&\s*${STRING}`, 'g'),
];
// The string literals, read left to right, so that the code between two strings is never one.
const LITERALS = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const WORD_S = /[A-Za-z]+\(s\)/g;

// What a source does by hand, as "line: what" (the line a match starts on).
export function offences(source: string): string[] {
  const code = withoutComments(source);
  const lineOf = (index: number) => code.slice(0, index).split('\n').length;
  const out: string[] = [];
  for (const pattern of HAND_WRITTEN) {
    for (const match of code.matchAll(pattern)) out.push(`${lineOf(match.index)}: a plural chosen by hand (use plural())`);
  }
  for (const literal of code.matchAll(LITERALS)) {
    if ((literal[0].match(WORD_S) ?? []).some(word => word !== 'http(s)')) {
      out.push(`${lineOf(literal.index)}: a "(s)" plural in a string (use plural())`);
    }
  }
  return out;
}

test('the guard catches what it should (probe)', () => {
  // Refused: the shapes the app used before #353, and the ones a review found missing.
  expect(offences("const s = `${n} song${n === 1 ? '' : 's'}`;")).toHaveLength(1);
  expect(offences("{count} {count === 1 ? 'song' : 'songs'}")).toHaveLength(1);
  expect(offences("`${n} entr${n > 1 ? 'ies' : 'y'} deleted`")).toHaveLength(1);
  expect(offences('${n !== 1 ? "were" : "was"}')).toHaveLength(1);
  expect(offences("n >= 2 ? 'these songs' : 'this song'")).toHaveLength(1);
  expect(offences("n == 1 ? 'song' : 'songs'")).toHaveLength(1);
  expect(offences("(n === 1) ? 'song' : 'songs'")).toHaveLength(1);
  expect(offences("1 === n ? 'song' : 'songs'")).toHaveLength(1);
  expect(offences("1 === songs.length ? 'song' : 'songs'")).toHaveLength(1);
  expect(offences("`song${n !== 1 && 's'}`")).toHaveLength(1);
  expect(offences("{list.length === 1\n  ? 'No duration for this song.'\n  : 'No duration for these songs.'}")).toEqual([
    '1: a plural chosen by hand (use plural())',
  ]);
  expect(offences('<BulkActionBar count={n} noun="song(s)">')).toHaveLength(1);
  expect(offences('title="Delete song(s)"')).toHaveLength(1);
  expect(offences('const x = 1;\n\nconst t = `Delete ${n} song(s)?`;')).toEqual(['3: a "(s)" plural in a string (use plural())']);
  // Refused although not a plural: a guard can't tell (see the header).
  expect(offences("page === 1 ? 'first' : 'next'")).toHaveLength(1);
  // Let through: plural() itself, comparisons to 0, units, schemes, and comments.
  expect(offences("`${n} ${plural(n, 'song')}`")).toEqual([]);
  expect(offences("key={failed > 0 ? 'recap-alert' : 'recap-status'}")).toEqual([]);
  expect(offences("list.length === 0 ? 'Type a name' : 'Already selected'")).toEqual([]);
  expect(offences("n === 10 ? 'ten' : 'other'")).toEqual([]);
  expect(offences('<Field label="Duration (s)" />')).toEqual([]);
  expect(offences("const url = 'http(s)://example.com';")).toEqual([]);
  expect(offences("// Only http(s) links reach the bar; n === 1 ? 'a' : 'b'")).toEqual([]);
  expect(offences("const x = 1; // was n === 1 ? 'song' : 'songs'")).toEqual([]);
  expect(offences("/* n === 1\n ? 'song' : 'songs' */ const y = 2;")).toEqual([]);
  expect(offences("const u = 'http://x.test'; const v = n === 1 ? 'song' : 'songs';")).toHaveLength(1);
  // Code between two strings is not a string (#357: CatalogAdmin's duration field).
  expect(offences("setField('durationSeconds', s); setText(s != null ? format(s) : '');")).toEqual([]);
});

test('the guard reads the files the other guards read, stories included (sanity)', () => {
  const files = sourceFiles();
  expect(files).toEqual(expect.arrayContaining(['pages/Songs.tsx', 'components/Dialog.stories.tsx']));
});

test('no counted word is pluralised by hand in the front (#353: use plural())', () => {
  const offenders = sourceFiles().flatMap(file => offences(readSource(file)).map(what => `${file}:${what}`));
  expect(offenders).toEqual([]);
});

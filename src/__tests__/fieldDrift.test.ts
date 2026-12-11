import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #157 drift guard: fields and labels use the shared input-base / label-base classes
// (index.css). The song form's own recipe (rounded-md border-gray-300 p-2 …, and its
// labels) had been copied 16+ times; a hand-written copy anywhere fails here. The small
// uppercase labels of the session and topic forms are another, deliberate style.
const SRC = join(__dirname, '..');

const RECIPES: [string, RegExp[]][] = [
  ['a hand-written input (use input-base)', [/\brounded-md\b/, /\bborder-gray-300\b/, /(^|[\s'"`])p-2(?=[\s'"`]|$)/]],
  ['a hand-written label (use label-base)', [/\btext-sm font-medium text-gray-700\b/]],
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

test('no field or label recipe is written by hand', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    const rel = relative(SRC, file);
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      for (const [what, patterns] of RECIPES) {
        // A heading in the same type style is a section title, not a field label.
        if (/<h[1-6]\b/.test(line)) continue;
        if (patterns.every(p => p.test(line))) offenders.push(`${rel}:${i + 1} — ${what}`);
      }
    });
  }
  expect(offenders).toEqual([]);
});

// #272: a labelled field comes from <Field> (label, control, help, error, tied together for
// assistive tech). A `label-base` label written at a call site is a hand-rolled field. Files
// the migration (#273–#277) hasn't reached yet are listed; the list only shrinks: a listed
// file that no longer needs its exemption fails too, so it gets removed.
const LEGACY_FIELDS = [
  'components/AddAsInstrumentSelect.tsx',
  'components/CatalogFilters.tsx',
  'components/SongForm.tsx',
  'components/SongFormInstruments.tsx',
  'components/SongsList.tsx',
  'components/StreamingLinksEditor.tsx',
  'pages/CatalogAdmin.tsx',
  'pages/CatalogArtistAliases.tsx',
  'pages/CatalogCollectionCompose.tsx',
  'pages/LoginPage.tsx',
  'pages/MyPlaylistsPage.tsx',
  'pages/RegisterPage.tsx',
];

export const handRolledField = (line: string) => /\blabel-base\b/.test(line);

function filesWithHandRolledFields(): string[] {
  return sourceFiles(SRC).map(f => relative(SRC, f))
    .filter(rel => rel !== 'components/Field.tsx' && rel !== 'index.css')
    .filter(rel => readFileSync(join(SRC, rel), 'utf8').split('\n').some(handRolledField));
}

test('the field guard catches what it should (probe)', () => {
  expect(handRolledField('<label htmlFor="title" className="label-base">Title</label>')).toBe(true);
  expect(handRolledField('<Field label="Title">{c => <input {...c} className="input-base" />}</Field>')).toBe(false);
});

test('no hand-rolled labelled field outside <Field>, except files not migrated yet', () => {
  expect(filesWithHandRolledFields().filter(f => !LEGACY_FIELDS.includes(f))).toEqual([]);
});

test('the legacy field list only shrinks: every listed file still needs its exemption', () => {
  const files = filesWithHandRolledFields();
  expect(LEGACY_FIELDS.filter(f => !files.includes(f))).toEqual([]);
});

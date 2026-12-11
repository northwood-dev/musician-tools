import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #271 drift guards: cards come from <Card>, section titles from <SectionTitle> / <Section>
// (ADR 0001). A hand-rolled card (`card-base` at a call site) or a hand-styled h2 / h3 fails
// here. Files the migration (#273–#277) hasn't reached yet are listed below; the lists only
// shrink: a listed file that no longer needs its exemption fails too, so it gets removed.
const SRC = join(__dirname, '..');

const LEGACY_CARDS = [
  'components/BulkActionBar.tsx',
  'components/Disclosure.stories.tsx', // the songs sidebar's look, migrated with it (#273)
  'components/FiltersDisclosureButton.tsx',
  'components/SongsList.tsx',
  'components/SongsSidebar.tsx',
  'pages/CatalogAdmin.tsx',
  'pages/CatalogArtistAliases.tsx',
  'pages/CatalogEntry.tsx',
  'pages/MyHeatmapPage.tsx',
  'pages/MyInstrumentsPage.tsx',
  'pages/MyPlaylistsPage.tsx',
  'pages/MySessionsPage.tsx',
  'pages/Songs.tsx',
];

const LEGACY_TITLES = [
  'pages/Catalog.tsx',
  'pages/CatalogCollectionCompose.tsx',
  'pages/CatalogManage.tsx',
  'pages/MyHeatmapPage.tsx',
  'pages/MySessionsPage.tsx',
];

// The bricks themselves, and the dialog's own title (a dialog title, not a section's).
const OWNERS = ['components/Card.tsx', 'components/Section.tsx', 'components/Dialog.tsx'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : sourceFiles(path);
    // Stories are scanned too: they show the bricks, so they must use them as the app does.
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

export const handRolledCard = (line: string) => /\bcard-base\b/.test(line);
// An h2 / h3 that sets its own size and weight: a section title written by hand.
export const handRolledTitle = (line: string) => /<h[23]\b/.test(line)
  && /\btext-(base|lg|xl|2xl)\b/.test(line) && /\bfont-(medium|semibold|bold)\b/.test(line);

function filesWith(test: (line: string) => boolean): string[] {
  return sourceFiles(SRC).map(f => relative(SRC, f))
    .filter(rel => !OWNERS.includes(rel) && readFileSync(join(SRC, rel), 'utf8').split('\n').some(test));
}

test('the guards catch what they should (probe)', () => {
  expect(handRolledCard('<div className="card-base glass-effect p-4">')).toBe(true);
  expect(handRolledCard('<Card padding="lg">')).toBe(false);
  expect(handRolledTitle('<h2 className="text-lg font-semibold text-gray-900">Email</h2>')).toBe(true);
  expect(handRolledTitle('<h3 className="font-medium text-xl">Tuning</h3>')).toBe(true);
  expect(handRolledTitle('<SectionTitle>Email</SectionTitle>')).toBe(false);
  expect(handRolledTitle('<h2 className="sr-only">Results</h2>')).toBe(false);
});

test('no hand-rolled card outside <Card>, except files not migrated yet', () => {
  expect(filesWith(handRolledCard).filter(f => !LEGACY_CARDS.includes(f))).toEqual([]);
});

test('no hand-styled section title outside <SectionTitle>, except files not migrated yet', () => {
  expect(filesWith(handRolledTitle).filter(f => !LEGACY_TITLES.includes(f))).toEqual([]);
});

test('the legacy lists only shrink: every listed file still needs its exemption', () => {
  const cards = filesWith(handRolledCard);
  const titles = filesWith(handRolledTitle);
  expect(LEGACY_CARDS.filter(f => !cards.includes(f))).toEqual([]);
  expect(LEGACY_TITLES.filter(f => !titles.includes(f))).toEqual([]);
});

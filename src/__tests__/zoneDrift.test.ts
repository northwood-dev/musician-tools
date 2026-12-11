import { readFileSync } from 'fs';
import { join } from 'path';

// #273–#277 zone drift guard (ADR 0001): a file the token migration has reached uses only
// tokens and bricks. In its class names: no `dark:` (light and dark come with the tokens), no
// raw palette colour (gray-700, white, brand-500…), and no spacing from Tailwind's default
// scale or an arbitrary value (p-4, mt-6, gap-[10px]): padding, margin and gap use the intent
// scale (inside-*, between-*, section, gutter). Each migration ticket adds its files here;
// the list only grows. Sizes (w-4, h-10, max-w-…) are not spacing and stay allowed here.
const SRC = join(__dirname, '..');

export const MIGRATED: string[] = [
  'App.tsx',
  'components/ActiveFilterChips.tsx',
  'components/AddAsInstrumentSelect.tsx',
  'components/AutocompleteInput.tsx',
  'components/BulkActionBar.tsx',
  'components/BulkRecap.tsx',
  'components/BulkSetInstrument.tsx',
  'components/CatalogAddButton.tsx',
  'components/CatalogFilters.tsx',
  'components/CatalogList.tsx',
  'components/CatalogSourceBanner.tsx',
  'components/CollectionCard.tsx',
  'components/Disclosure.stories.tsx',
  'components/Disclosure.tsx',
  'components/DuplicateBanner.tsx',
  'components/EmptySonglistCollections.tsx',
  'components/ErrorScreens.tsx',
  'components/FiltersDisclosureButton.tsx',
  'components/Footer.tsx',
  'components/Header.tsx',
  'components/KeyboardShortcutsHelp.tsx',
  'components/LastPlayedValue.tsx',
  'components/MergeSuggestionDialog.tsx',
  'components/Pagination.tsx',
  'components/SelectionCheckbox.tsx',
  'components/SessionHistoryCard.tsx',
  'components/SongForm.tsx',
  'components/SongFormInstruments.tsx',
  'components/SongName.stories.tsx',
  'components/SongName.tsx',
  'components/SonglistCatalogSuggestions.tsx',
  'components/SongsList.tsx',
  'components/SongsSidebar.tsx',
  'components/StickyActionBar.tsx',
  'components/StreamingLinksEditor.tsx',
  'components/Toast.tsx',
  'components/VerifyEmailBanner.tsx',
  'pages/Catalog.tsx',
  'pages/CatalogAdmin.tsx',
  'pages/CatalogArtistAliases.tsx',
  'pages/CatalogCollection.tsx',
  'pages/CatalogCollectionCompose.tsx',
  'pages/CatalogEntry.tsx',
  'pages/CatalogManage.tsx',
  'pages/CatalogSuggestions.tsx',
  'pages/ForgotPasswordPage.tsx',
  'pages/HomePage.tsx',
  'pages/LoginPage.tsx',
  'pages/MyHeatmapPage.tsx',
  'pages/MyInstrumentsPage.tsx',
  'pages/MyPlaylistsPage.tsx',
  'pages/MySessionsPage.tsx',
  'pages/MyTopicsPage.tsx',
  'pages/ProfilePage.tsx',
  'pages/RegisterPage.tsx',
  'pages/ResetPasswordPage.tsx',
  'pages/Songs.tsx',
  'pages/VerifyEmailPage.tsx',
];

const PALETTE = /^(gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand|primary)-\d+$|^(white|black)$/;
const COLOUR = /^(bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|from|via|to|fill|stroke|placeholder|accent|caret|decoration|divide)-(.+?)(\/\d+)?$/;
const SPACING = /^-?(p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)-(\d+(\.\d+)?|px|\[[^\]]+\])$/;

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
  expect(offenders("navigate('/my-heatmap'); const to = 'to-do'; className=\"w-4 h-10 max-w-3xl text-sm\"")).toEqual([]);
});

test.each(MIGRATED.length ? MIGRATED : ['(none yet)'])('%s uses only tokens', (file) => {
  if (file === '(none yet)') return;
  expect(offenders(readFileSync(join(SRC, file), 'utf8'))).toEqual([]);
});

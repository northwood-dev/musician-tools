import { useState } from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import SongsSidebar, { type SongsSidebarProps } from '../components/SongsSidebar';

function makeProps(overrides: Partial<SongsSidebarProps> = {}): SongsSidebarProps {
  return {
    // UI state
    mobileFiltersOpen: true,
    setMobileFiltersOpen: jest.fn(),
    activeFilterCount: 0,
    sidebarExpanded: true,
    setSidebarExpanded: jest.fn(),
    filtersAccordionOpen: true,
    setFiltersAccordionOpen: jest.fn(),
    playlistAccordionOpen: false,
    setPlaylistAccordionOpen: jest.fn(),
    tuningAccordionOpen: false,
    setTuningAccordionOpen: jest.fn(),
    difficultyAccordionOpen: true,
    setDifficultyAccordionOpen: jest.fn(),
    capoAccordionOpen: true,
    setCapoAccordionOpen: jest.fn(),
    techniqueAccordionOpen: false,
    setTechniqueAccordionOpen: jest.fn(),
    genreAccordionOpen: false,
    setGenreAccordionOpen: jest.fn(),
    keyAccordionOpen: true,
    setKeyAccordionOpen: jest.fn(),
    bpmAccordionOpen: false,
    setBpmAccordionOpen: jest.fn(),
    pitchAccordionOpen: false,
    setPitchAccordionOpen: jest.fn(),
    timeSignatureAccordionOpen: false,
    setTimeSignatureAccordionOpen: jest.fn(),
    modeAccordionOpen: true,
    setModeAccordionOpen: jest.fn(),
    languageAccordionOpen: false,
    setLanguageAccordionOpen: jest.fn(),

    // Filters
    instrumentFilter: '',
    myInstrumentFilter: '',
    instrumentDifficultyFilter: '',
    capoFilter: '',
    tuningFilter: '',
    technicianFilters: new Set<string>(),
    techniqueMatchMode: 'any',
    genreFilters: new Set<string>(),
    genreMatchMode: 'any',
    keyFilter: '',
    bpmMinFilter: '',
    bpmMaxFilter: '',
    pitchStandardMinFilter: '',
    pitchStandardMaxFilter: '',
    playlistFilter: '',
    timeSignatureFilter: '',
    modeFilter: '',
    languageFilters: new Set<string>(),
    languageMatchMode: 'any',

    // Filter setters
    setInstrumentFilter: jest.fn(),
    setMyInstrumentFilter: jest.fn(),
    setInstrumentDifficultyFilter: jest.fn(),
    setCapoFilter: jest.fn(),
    setTuningFilter: jest.fn(),
    toggleTechniqueFilter: jest.fn(),
    clearTechniqueFilters: jest.fn(),
    setTechniqueMatchMode: jest.fn(),
    toggleGenreFilter: jest.fn(),
    clearGenreFilters: jest.fn(),
    setGenreMatchMode: jest.fn(),
    setKeyFilter: jest.fn(),
    setBpmMinFilter: jest.fn(),
    setBpmMaxFilter: jest.fn(),
    setPitchStandardMinFilter: jest.fn(),
    setPitchStandardMaxFilter: jest.fn(),
    setPlaylistFilter: jest.fn(),
    setTimeSignatureFilter: jest.fn(),
    setModeFilter: jest.fn(),
    toggleLanguageFilter: jest.fn(),
    clearLanguageFilters: jest.fn(),
    setLanguageMatchMode: jest.fn(),

    // Data
    playlists: [],
    playlistsLoadStatus: 'loaded',
    onRetryPlaylists: jest.fn(),
    myInstruments: [],
    instrumentTypeOptions: [],
    tuningFilterOptions: [],
    genreOptions: [],
    availableTechniqueFilters: [],
    languageFilterOptions: [],
    showTuningFilters: false,
    ...overrides
  };
}

test('renders time signature and BPM accordions and toggles open state', () => {
  const props = makeProps();
  render(<SongsSidebar {...props} />);
  const tsButton = screen.getByText('Time signature');
  fireEvent.click(tsButton);
  expect(props.setTimeSignatureAccordionOpen).toHaveBeenCalledWith(true);

  const bpmButton = screen.getByText('BPM');
  fireEvent.click(bpmButton);
  expect(props.setBpmAccordionOpen).toHaveBeenCalledWith(true);
});

// #290: one "Clear all", at the end of the active-filter chips (under the search), not here.
test('the sidebar has no "Clear all"', () => {
  render(<SongsSidebar {...makeProps()} />);
  expect(screen.queryByText('Clear all')).not.toBeInTheDocument();
});

test('mobileFiltersOpen gates the filters below lg (hidden class), always shown at lg; the card and its toggle stay', () => {
  // #290: the "Filters" toggle heads the card, so the card stays; only its body hides.
  const { rerender } = render(<SongsSidebar {...makeProps({ mobileFiltersOpen: false })} />);
  const body = () => document.getElementById('songs-filters-body') as HTMLElement;
  // Token-match (not substring) so the standalone `hidden` isn't confused with `overflow-hidden`.
  expect(body().className.split(/\s+/)).toContain('hidden');   // hidden below lg when closed
  expect(body().className.split(/\s+/)).toContain('lg:block'); // but shown on desktop
  expect(document.getElementById('songs-sidebar')!.className.split(/\s+/)).not.toContain('hidden');
  expect(screen.getByRole('button', { name: 'Show filters' })).toHaveAttribute('aria-controls', 'songs-filters-body');

  rerender(<SongsSidebar {...makeProps({ mobileFiltersOpen: true })} />);
  expect(body().className.split(/\s+/)).not.toContain('hidden');
});
// #290: each module's own "Clear" (named "Clear <module>"), only while the module filters.
const OPEN = {
  filtersAccordionOpen: true, playlistAccordionOpen: true, techniqueAccordionOpen: true,
  genreAccordionOpen: true, languageAccordionOpen: true,
};
test('no module shows a "Clear" while it filters nothing', () => {
  render(<SongsSidebar {...makeProps({
    ...OPEN, genreOptions: ['Rock'], languageFilterOptions: [], // no languages at all: no Clear either
    playlists: [{ uid: 'p1', name: 'Gig' }],
  })} />);
  expect(screen.queryByRole('button', { name: /^Clear/ })).not.toBeInTheDocument();
});

test('a module that filters shows "Clear", named after it, which clears that module', () => {
  const props = makeProps({
    ...OPEN, instrumentFilter: 'Guitar', genreOptions: ['Rock'], genreFilters: new Set(['Rock']),
    languageFilterOptions: ['French'], languageFilters: new Set(['French']),
    availableTechniqueFilters: ['Tapping'], technicianFilters: new Set(['Tapping']),
    playlists: [{ uid: 'p1', name: 'Gig' }], playlistFilter: 'p1',
  });
  render(<SongsSidebar {...props} />);
  for (const name of ['Instrument', 'Playlist', 'Technique', 'Genre', 'Language']) {
    expect(screen.getByRole('button', { name: `Clear ${name}` })).toHaveTextContent(/^Clear$/);
  }
  fireEvent.click(screen.getByRole('button', { name: 'Clear Genre' }));
  expect(props.clearGenreFilters).toHaveBeenCalled();
  expect(props.toggleGenreFilter).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear Language' }));
  expect(props.clearLanguageFilters).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear Technique' }));
  expect(props.clearTechniqueFilters).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear Playlist' }));
  expect(props.setPlaylistFilter).toHaveBeenCalledWith('');
});

// #370: "Filter by playlist" is a field you type in, not a menu of every playlist.
const PLAYLISTS = [
  { uid: 'p1', name: 'Gig Friday' },
  { uid: 'p2', name: 'Jazz standards' },
  { uid: 'p3', name: 'Gig Saturday' },
];
function PlaylistHarness(overrides: Partial<SongsSidebarProps>) {
  const [playlistFilter, setPlaylistFilter] = useState(overrides.playlistFilter ?? '');
  return <SongsSidebar {...makeProps({
    playlistAccordionOpen: true, playlists: PLAYLISTS, ...overrides, playlistFilter, setPlaylistFilter,
  })} />;
}
const playlistField = () => screen.getByRole('combobox', { name: 'Filter by playlist' });
const openList = async () => { await act(async () => { playlistField().focus(); }); };
const typeIn = async (text: string) => {
  await act(async () => { fireEvent.change(playlistField(), { target: { value: text } }); });
};
const optionNames = () => screen.queryAllByRole('option').map(o => o.textContent);

test('the playlist filter reads "All playlists" with none chosen, and the chosen name otherwise', () => {
  const { unmount } = render(<PlaylistHarness />);
  expect(playlistField()).toHaveValue('');
  expect(playlistField()).toHaveAttribute('placeholder', 'All playlists');
  unmount();
  render(<PlaylistHarness playlistFilter="p2" />);
  expect(playlistField()).toHaveValue('Jazz standards');
});

test('a click lists every playlist; typing narrows it; a pick filters and shows its name', async () => {
  render(<PlaylistHarness />);
  await openList();
  expect(optionNames()).toEqual(['Gig Friday', 'Jazz standards', 'Gig Saturday']);
  await typeIn('gig');
  expect(optionNames()).toEqual(['Gig Friday', 'Gig Saturday']);
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Gig Saturday' })); });
  expect(playlistField()).toHaveValue('Gig Saturday');
  // Filtering, the module shows its Clear, which goes back to all.
  fireEvent.click(screen.getByRole('button', { name: 'Clear Playlist' }));
  expect(playlistField()).toHaveValue('');
});

test('leaving the field, or Escape, without a pick puts the chosen name back', async () => {
  render(<PlaylistHarness playlistFilter="p1" />);
  await openList();
  await typeIn('jaz');
  await act(async () => { playlistField().blur(); });
  expect(playlistField()).toHaveValue('Gig Friday');

  await openList();
  await typeIn('jaz');
  // One Escape closes the list and puts the name back.
  await act(async () => { fireEvent.keyDown(playlistField(), { key: 'Escape' }); });
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(playlistField()).toHaveValue('Gig Friday');
});

test('the playlist list says why it is empty', async () => {
  const { unmount } = render(<PlaylistHarness playlists={[]} />);
  await openList();
  expect(screen.getByText('No playlists yet')).toBeInTheDocument();
  unmount();

  render(<PlaylistHarness />);
  await openList();
  await typeIn('zzz');
  expect(screen.getByText('No playlist matches')).toBeInTheDocument();
});

test('while the playlists load or after they failed, the list says so, with Retry', async () => {
  const onRetryPlaylists = jest.fn();
  render(<PlaylistHarness playlists={[]} playlistsLoadStatus="failed" onRetryPlaylists={onRetryPlaylists} />);
  await openList();
  const list = screen.getByRole('listbox');
  fireEvent.click(within(list).getByRole('button', { name: /Retry/ }));
  expect(onRetryPlaylists).toHaveBeenCalled();
});

// The names are the user's own: no red spell-check underline under them.
test('the playlist filter has no spell check', () => {
  render(<PlaylistHarness />);
  expect(playlistField()).toHaveAttribute('spellcheck', 'false');
});

// After a pick the cursor stays in the field: a second click selects the name again, so typing
// replaces it rather than adding to it ("GigJazz" matched nothing).
test('a click in the field already focused selects the chosen name again', async () => {
  render(<PlaylistHarness />);
  await openList();
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Jazz standards' })); });
  const field = playlistField() as HTMLInputElement;
  field.setSelectionRange(field.value.length, field.value.length); // the caret at the end
  let caretMoves = true;
  await act(async () => { caretMoves = fireEvent.mouseDown(field); });
  expect(caretMoves).toBe(false); // the press doesn't put the caret under the pointer
  expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Jazz standards'.length]);
  expect(field).toHaveAttribute('aria-expanded', 'true'); // and the list opens again
});

// A filter restored from the browser, its playlist not loaded yet: never "All playlists" over a
// filtered list.
test('a filter whose playlist is not loaded yet says so, not "All playlists"', () => {
  const { unmount } = render(<PlaylistHarness playlists={[]} playlistFilter="p1" playlistsLoadStatus="loading" />);
  expect(playlistField()).toHaveAttribute('placeholder', 'Loading…');
  unmount();
  render(<PlaylistHarness playlists={[]} playlistFilter="p1" playlistsLoadStatus="failed" />);
  expect(playlistField()).toHaveAttribute('placeholder', 'Playlists not loaded');
});

// #372: typing right after a pick replaces the name ("dsdddf" + "wd" read "dsdddfwd").
test('typing right after a pick replaces the chosen name', async () => {
  render(<PlaylistHarness />);
  await openList();
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Jazz standards' })); });
  const field = playlistField() as HTMLInputElement;
  expect(field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0)).toBe('Jazz standards');
});

import { render, screen, fireEvent } from '@testing-library/react';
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

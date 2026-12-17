import { Link } from 'react-router-dom';
import { isRealInstrument, type ActiveFilterChip } from '../utils/songFilters';
import { ActiveFilterChips } from './ActiveFilterChips';
import { useKeyboardShortcut } from '../hooks/useKeyboardShortcut';
import type { Song } from '../services/songService';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from './PlaylistsLoadMessage';
import { useCallback, useRef, type ReactNode, type RefObject } from 'react';
import SongsSidebar, { type SongsSidebarProps } from './SongsSidebar';
import type { FilterSectionId } from '../utils/filterSections';
import { BulkActionBar } from './BulkActionBar';
import { RowSelectionCheckbox, SelectAllCheckbox } from './SelectionCheckbox';
import { selectionCell } from '../utils/selectionCell';
import { CloseButton } from './CloseButton';
import { Page } from './Page';
import { Card } from './Card';
import { Field } from './Field';
import { cn } from '../utils/cn';
import { Panel } from './Panel';
import { EmptyState } from './EmptyState';
import { ListSkeleton } from './ListSkeleton';
import { LoadFailed } from './LoadFailed';
import { LastPlayedValue } from './LastPlayedValue';
import SonglistCatalogSuggestions from './SonglistCatalogSuggestions';
import { findExistingIn } from '../hooks/useSonglistMatcher';
import { songLabel } from '../utils/songLabel';
import { celebratePlayed } from '../utils/celebratePlayed';

export interface SongsListProps {
  // State
  songs: Song[];
  filteredSongs: Song[];
  displayedSongs: Song[];
  loading: boolean;
  /** The songs have loaded once: from then on an action's request (loading) keeps the table on
   *  screen, its controls disabled; the skeleton only stands for a list not loaded yet (#351:
   *  the table used to flash into the skeleton on every bulk action, and the bar under it jumped). */
  songsLoaded: boolean;
  /** #224: the songs didn't load — said in place of the list, with Retry. */
  loadFailed: boolean;
  onRetryLoad: () => void;
  
  // Search & filters
  searchQuery: string;
  // #191: a song added from the Catalog suggestions of an empty search.
  onAddedFromCatalog: (song: Song) => void;
  instrumentFilter: string;
  myInstrumentFilter: string;
  instrumentDifficultyFilter: number | '';
  capoFilter: number | '';
  tuningFilter: string;
  technicianFilters: Set<string>;
  techniqueMatchMode: 'all' | 'any';
  genreFilters: Set<string>;
  genreMatchMode: 'all' | 'any';
  keyFilter: string;
  bpmMinFilter: string;
  bpmMaxFilter: string;
  pitchStandardMinFilter: string;
  pitchStandardMaxFilter: string;
  playlistFilter: string;
  timeSignatureFilter: string;
  modeFilter: string;
  languageFilters: Set<string>;
  languageMatchMode: 'all' | 'any';
  languageFilterOptions: string[];
  selectedSongs: Set<string>;
  
  // UI state
  sidebarExpanded: boolean;
  mobileFiltersOpen: boolean;
  setMobileFiltersOpen: (o: boolean) => void;
  filtersAccordionOpen: boolean;
  playlistAccordionOpen: boolean;
  tuningAccordionOpen: boolean;
  difficultyAccordionOpen: boolean;
  capoAccordionOpen: boolean;
  techniqueAccordionOpen: boolean;
  genreAccordionOpen: boolean;
  keyAccordionOpen: boolean;
  bpmAccordionOpen: boolean;
  pitchAccordionOpen: boolean;
  timeSignatureAccordionOpen: boolean;
  modeAccordionOpen: boolean;
  languageAccordionOpen: boolean;
  bulkPlaylistOpen: boolean;
  
  // Data
  playlists: Array<{ uid: string; name: string; songUids?: string[] }>;
  playlistsLoadStatus: PlaylistsLoadStatus;
  /** #71: the bulk Set instrument action, owned by the page. */
  /** The Set instrument button and its panel; given an anchor (#362: the action moved into the
   *  bar's Actions menu), only the panel, opening there. */
  bulkSetInstrument: (anchor?: RefObject<HTMLElement | null>) => ReactNode;
  onRetryPlaylists: () => void;
  myInstruments: Array<{ uid: string; type?: string; name: string }>;
  instrumentTypeOptions: string[];
  tuningFilterOptions: Array<{ value: string; label: string }>;
  genreOptions: string[];
  availableTechniqueFilters: string[];
  allDisplayedSelected: boolean;
  someDisplayedSelected: boolean;
  activeFilterCount: number;
  /** #188: one chip per active filter value, shown under the search field. */
  activeFilterChips: ActiveFilterChip[];
  onRemoveFilterChip: (chip: ActiveFilterChip) => void;
  showTuningFilters: boolean;
  bulkPlaylistSelection: Set<string>;
  
  // Handlers
  setSearchQuery: (q: string) => void;
  setInstrumentFilter: (f: string) => void;
  setMyInstrumentFilter: (f: string) => void;
  setInstrumentDifficultyFilter: (f: number | '') => void;
  setCapoFilter: (f: number | '') => void;
  setTuningFilter: (f: string) => void;
  toggleTechniqueFilter: (t: string) => void;
  clearTechniqueFilters: () => void;
  setTechniqueMatchMode: (m: 'all' | 'any') => void;
  toggleGenreFilter: (g: string) => void;
  clearGenreFilters: () => void;
  setGenreMatchMode: (m: 'all' | 'any') => void;
  setKeyFilter: (f: string) => void;
  setBpmMinFilter: (v: string) => void;
  setBpmMaxFilter: (v: string) => void;
  setPitchStandardMinFilter: (v: string) => void;
  setPitchStandardMaxFilter: (v: string) => void;
  setPlaylistFilter: (f: string) => void;
  setTimeSignatureFilter: (f: string) => void;
  setModeFilter: (f: string) => void;
  toggleLanguageFilter: (l: string) => void;
  clearLanguageFilters: () => void;
  setLanguageMatchMode: (m: 'all' | 'any') => void;
  setLanguageAccordionOpen: (o: boolean) => void;
  setSidebarExpanded: (e: boolean) => void;
  setFiltersAccordionOpen: (o: boolean) => void;
  setPlaylistAccordionOpen: (o: boolean) => void;
  setTuningAccordionOpen: (o: boolean) => void;
  setDifficultyAccordionOpen: (o: boolean) => void;
  setCapoAccordionOpen: (o: boolean) => void;
  setTechniqueAccordionOpen: (o: boolean) => void;
  setGenreAccordionOpen: (o: boolean) => void;
  setKeyAccordionOpen: (o: boolean) => void;
  setBpmAccordionOpen: (o: boolean) => void;
  setPitchAccordionOpen: (o: boolean) => void;
  setTimeSignatureAccordionOpen: (o: boolean) => void;
  setModeAccordionOpen: (o: boolean) => void;
  openBulkPlaylistPicker: () => void;
  /** Opens the Set instrument panel (#362: from the Actions menu). */
  openBulkSetInstrument: () => void;
  /** The Set instrument panel is open: the bar holds its layout meanwhile (#362). */
  bulkInstrumentOpen: boolean;
  closeBulkPlaylistPicker: () => void;
  toggleSelectSong: (uid: string) => void;
  toggleSelectAll: () => void;
  toggleBulkPlaylistSelection: (uid: string) => void;
  handleApplySelectedToPlaylists: () => void;
  handleMarkSelectedAsPlayedNow: () => Promise<boolean>;
  handleDeleteSelected: () => void;
  // Unticks every song (#351: the bar's ✕ Clear selection).
  clearSelection: () => void;
  clearAllFilters: () => void;
  /** #198: the sidebar sections shown, in order, and the controls to change them. */
  filterSections: readonly FilterSectionId[];
  filterSectionsLayout: NonNullable<SongsSidebarProps['layout']>;
  
  // Callbacks
  onEdit: (song: Song) => void;
  onAddNew: () => void;
  // #192: open the add form with this title prefilled (from an empty search).
  onAddNewWithTitle: (title: string) => void;
  
  // Additional handlers
  getLastPlayedForSong: (uid: string) => string | undefined;
  /** #242: songs whose plays didn't load — "?" in Last played, not "-" (never played). */
  unknownPlays: Set<string>;
  /** #242: what didn't load besides the songs, with its Retry (always mounted: a live region). */
  partialLoadNotice: ReactNode;
  formatLastPlayed: (date: string | undefined) => string;
  SortHeader: (props: { column: string; label: string; align?: 'left' | 'right' }) => ReactNode;
}

export default function SongsList(props: SongsListProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const markButton = useRef<HTMLButtonElement>(null);
  // #195: when the last chip goes, focus returns to the search field.
  const focusSearch = useCallback(() => searchInputRef.current?.focus(), []);
  // #187: / puts the cursor in the search.
  useKeyboardShortcut('/', focusSearch);
  const trimmedSearch = props.searchQuery.trim(); // #191 / #192: what an empty search offers to find or create
  // The selection bar (#351): one line stuck at the bottom of the list's column, placed after the
  // list so it rests under it. #224: no bulk action on songs that didn't load (a selection kept
  // from a visit). Mark as played is the one blue button, and only with a real instrument (#98:
  // a play with no instrument feeds no session); Delete selected lives in the Actions menu.
  const selectionBar = (
    <BulkActionBar
      count={props.loadFailed ? 0 : props.selectedSongs.size}
      noun="song"
      onClear={props.clearSelection}
      busy={props.loading}
      secondary={[
        // Most important first: the last one leaves for the Actions menu first (#362).
        {
          key: 'playlist',
          label: 'Add to playlist',
          open: props.bulkPlaylistOpen,
          onSelect: props.openBulkPlaylistPicker,
          disabled: props.loading,
          // The bulk Add to playlist menu closes like its ✕ on an outside press or Escape, and
          // like its ✕ not while the page is loading (#38): the Panel brick (Radix Popover,
          // #315) gives the behaviour.
          render: anchor => (
            <Panel
              open={props.bulkPlaylistOpen}
              onOpenChange={next => (next ? props.openBulkPlaylistPicker() : props.closeBulkPlaylistPicker())}
              blocked={props.loading}
              side="top"
              anchor={anchor}
              trigger={<button type="button" className="btn-secondary" disabled={props.loading}>Add to playlist</button>}
              title="Select playlists"
              onClose={props.closeBulkPlaylistPicker}
              closeDisabled={props.loading}
            >
              {props.playlists.length === 0 && props.playlistsLoadStatus !== 'loaded' ? (
                <p className="text-sm text-text-subtle">
                  <PlaylistsLoadMessage status={props.playlistsLoadStatus} onRetry={props.onRetryPlaylists} />
                </p>
              ) : props.playlists.length === 0 ? (
                <p className="text-sm text-text-subtle">
                  No playlists yet.{' '}
                  <Link to="/my-playlists" className="text-accent-text hover:underline">Create one</Link>
                </p>
              ) : (
                <>
                  <div className="max-h-48 overflow-y-auto space-y-between-xs mb-between-md">
                    {props.playlists.map(pl => (
                      <label
                        key={pl.uid}
                        className="flex items-center gap-between-md cursor-pointer hover:bg-surface-hover p-inside-xs rounded-sm"
                      >
                        <input
                          type="checkbox"
                          checked={props.bulkPlaylistSelection.has(pl.uid)}
                          onChange={() => props.toggleBulkPlaylistSelection(pl.uid)}
                          className="cursor-pointer"
                        />
                        <span className="text-sm text-text">{pl.name}</span>
                        <span className="text-xs text-text-subtle">{(pl.songUids || []).length}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-between-sm">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={props.closeBulkPlaylistPicker}
                      disabled={props.loading}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={props.handleApplySelectedToPlaylists}
                      disabled={props.bulkPlaylistSelection.size === 0 || props.loading}
                    >
                      Add
                    </button>
                  </div>
                </>
              )}
            </Panel>
          ),
        },
        {
          key: 'instrument',
          label: 'Set instrument',
          open: props.bulkInstrumentOpen,
          onSelect: props.openBulkSetInstrument,
          disabled: props.loading,
          render: props.bulkSetInstrument,
        },
      ]}
      primary={isRealInstrument(props.instrumentFilter) ? (
        <button
          ref={markButton}
          type="button"
          className="btn-primary whitespace-nowrap"
          // #350: one celebration per click, however many songs were marked.
          onClick={() => { void props.handleMarkSelectedAsPlayedNow().then(ok => { if (ok) celebratePlayed(markButton.current); }); }}
          disabled={props.loading}
          // #362: in a narrow bar (below --container-bar-wide: a phone, or a column narrowed by
          // the sidebar) it reads "Played on Guitar"; its name stays whole.
          aria-label={`Mark as played on ${props.instrumentFilter}`}
        >
          <span className="@bar-wide:hidden">{`Played on ${props.instrumentFilter}`}</span>
          <span className="hidden @bar-wide:inline">{`Mark as played on ${props.instrumentFilter}`}</span>
        </button>
      ) : undefined}
      destructive={{ label: 'Delete selected', onSelect: props.handleDeleteSelected, disabled: props.loading }}
    />
  );

  return (
    <Page
      width="wide"
      title="Songlist"
      description="Manage your songs, filters, and playlists."
      actions={(
        <button
          type="button"
          className="btn-primary"
          onClick={props.onAddNew}
          disabled={props.loading}
          title="Add a song (N)"
          aria-keyshortcuts="n"
        >
          Add a song
        </button>
      )}
    >
      <div className="flex flex-col lg:flex-row gap-between-xl items-start">
        <SongsSidebar
          mobileFiltersOpen={props.mobileFiltersOpen}
          setMobileFiltersOpen={props.setMobileFiltersOpen}
          activeFilterCount={props.activeFilterCount}
          sidebarExpanded={props.sidebarExpanded}
          setSidebarExpanded={props.setSidebarExpanded}
          filtersAccordionOpen={props.filtersAccordionOpen}
          setFiltersAccordionOpen={props.setFiltersAccordionOpen}
          playlistAccordionOpen={props.playlistAccordionOpen}
          setPlaylistAccordionOpen={props.setPlaylistAccordionOpen}
          tuningAccordionOpen={props.tuningAccordionOpen}
          setTuningAccordionOpen={props.setTuningAccordionOpen}
          difficultyAccordionOpen={props.difficultyAccordionOpen}
          setDifficultyAccordionOpen={props.setDifficultyAccordionOpen}
          capoAccordionOpen={props.capoAccordionOpen}
          setCapoAccordionOpen={props.setCapoAccordionOpen}
          techniqueAccordionOpen={props.techniqueAccordionOpen}
          setTechniqueAccordionOpen={props.setTechniqueAccordionOpen}
          genreAccordionOpen={props.genreAccordionOpen}
          setGenreAccordionOpen={props.setGenreAccordionOpen}
          keyAccordionOpen={props.keyAccordionOpen}
          setKeyAccordionOpen={props.setKeyAccordionOpen}
          bpmAccordionOpen={props.bpmAccordionOpen}
          setBpmAccordionOpen={props.setBpmAccordionOpen}
          pitchAccordionOpen={props.pitchAccordionOpen}
          setPitchAccordionOpen={props.setPitchAccordionOpen}
          timeSignatureAccordionOpen={props.timeSignatureAccordionOpen}
          setTimeSignatureAccordionOpen={props.setTimeSignatureAccordionOpen}
          modeAccordionOpen={props.modeAccordionOpen}
          setModeAccordionOpen={props.setModeAccordionOpen}
          instrumentFilter={props.instrumentFilter}
          myInstrumentFilter={props.myInstrumentFilter}
          instrumentDifficultyFilter={props.instrumentDifficultyFilter}
          capoFilter={props.capoFilter}
          tuningFilter={props.tuningFilter}
          technicianFilters={props.technicianFilters}
          techniqueMatchMode={props.techniqueMatchMode}
          genreFilters={props.genreFilters}
          genreMatchMode={props.genreMatchMode}
          keyFilter={props.keyFilter}
          bpmMinFilter={props.bpmMinFilter}
          bpmMaxFilter={props.bpmMaxFilter}
          pitchStandardMinFilter={props.pitchStandardMinFilter}
          pitchStandardMaxFilter={props.pitchStandardMaxFilter}
          playlistFilter={props.playlistFilter}
          timeSignatureFilter={props.timeSignatureFilter}
          modeFilter={props.modeFilter}
          languageFilters={props.languageFilters}
          languageMatchMode={props.languageMatchMode}
          languageAccordionOpen={props.languageAccordionOpen}
          languageFilterOptions={props.languageFilterOptions}
          setInstrumentFilter={props.setInstrumentFilter}
          setMyInstrumentFilter={props.setMyInstrumentFilter}
          setInstrumentDifficultyFilter={props.setInstrumentDifficultyFilter}
          setCapoFilter={props.setCapoFilter}
          setTuningFilter={props.setTuningFilter}
          toggleTechniqueFilter={props.toggleTechniqueFilter}
          clearTechniqueFilters={props.clearTechniqueFilters}
          setTechniqueMatchMode={props.setTechniqueMatchMode}
          toggleGenreFilter={props.toggleGenreFilter}
          clearGenreFilters={props.clearGenreFilters}
          setGenreMatchMode={props.setGenreMatchMode}
          setKeyFilter={props.setKeyFilter}
          setBpmMinFilter={props.setBpmMinFilter}
          setBpmMaxFilter={props.setBpmMaxFilter}
          setPitchStandardMinFilter={props.setPitchStandardMinFilter}
          setPitchStandardMaxFilter={props.setPitchStandardMaxFilter}
          setPlaylistFilter={props.setPlaylistFilter}
          setTimeSignatureFilter={props.setTimeSignatureFilter}
          setModeFilter={props.setModeFilter}
          toggleLanguageFilter={props.toggleLanguageFilter}
          clearLanguageFilters={props.clearLanguageFilters}
          setLanguageMatchMode={props.setLanguageMatchMode}
          setLanguageAccordionOpen={props.setLanguageAccordionOpen}
          playlists={props.playlists}
          myInstruments={props.myInstruments}
          instrumentTypeOptions={props.instrumentTypeOptions}
          tuningFilterOptions={props.tuningFilterOptions}
          genreOptions={props.genreOptions}
          availableTechniqueFilters={props.availableTechniqueFilters}
          showTuningFilters={props.showTuningFilters}
          sections={props.filterSections}
          layout={props.filterSectionsLayout}
        />
        <div className="w-full lg:flex-1 min-w-0 space-y-between-lg">
          <Card>
            <Field label="Search">
              {control => (
                <div className="relative">
                  <input
                    {...control}
                    ref={searchInputRef}
                    aria-keyshortcuts="/"
                    type="text"
                    placeholder="Search by artist, title, or album…"
                    value={props.searchQuery}
                    onChange={e => props.setSearchQuery(e.target.value)}
                    className="input-base pr-tap-target"
                  />
                  {props.searchQuery && (
                    <CloseButton label="Clear search" onClick={() => props.setSearchQuery('')} className="absolute right-1 top-1/2 -translate-y-1/2" />
                  )}
                </div>
              )}
            </Field>
            <ActiveFilterChips chips={props.activeFilterChips} onRemove={props.onRemoveFilterChip} onClearAll={props.clearAllFilters} onEmptied={focusSearch} />
          </Card>
          {props.partialLoadNotice}
          <LoadFailed failed={props.loadFailed} onRetry={props.onRetryLoad}>Couldn't load your songlist.</LoadFailed>
          {props.loading && !props.songsLoaded ? (
            <ListSkeleton rows={6} label="Loading…" />
          ) : props.loadFailed ? null : props.filteredSongs.length === 0 ? (
            <Card padding="none">
              <EmptyState
                action={props.activeFilterCount > 0 && (
                  <button type="button" className="btn-link" onClick={props.clearAllFilters}>Clear filters</button>
                )}
              >
                {emptyListMessage(props.activeFilterCount > 0, props.searchQuery !== '')}
              </EmptyState>
              {props.songs.length > 0 && trimmedSearch.length >= 2 && (
                <div className="px-inside-lg pb-inside-lg">
                  <SonglistCatalogSuggestions
                    search={trimmedSearch}
                    findExisting={entry => findExistingIn(props.songs, entry)}
                    onAdded={props.onAddedFromCatalog}
                    preferredInstrument={isRealInstrument(props.instrumentFilter) ? props.instrumentFilter : undefined}
                  />
                  <button type="button" className="btn-link mt-between-lg" onClick={() => props.onAddNewWithTitle(trimmedSearch)}>
                    Add "{trimmedSearch}" as a new song
                  </button>
                </div>
              )}
            </Card>
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-text hover:bg-surface-hover">
                    <tr>
                      <th className={selectionCell('text-center p-inside-sm border-b border-border w-12')}>
                        <SelectAllCheckbox
                          allSelected={props.allDisplayedSelected}
                          someSelected={props.someDisplayedSelected}
                          onToggle={props.toggleSelectAll}
                          disabled={props.loading}
                        />
                      </th>
                      <props.SortHeader column="artist" label="Artist" />
                      <props.SortHeader column="title" label="Title" />
                      <props.SortHeader column="lastPlayed" label="Last played" align="right" />
                    </tr>
                  </thead>
                  <tbody>
                    {props.displayedSongs.map(song => (
                      <tr
                        key={song.uid}
                        className={cn('border-b border-border cursor-pointer', props.selectedSongs.has(song.uid) ? 'bg-selected hover:bg-selected-hover' : 'hover:bg-surface-hover')}
                        // Row click opens the song (its edit form); selection is
                        // reserved to the checkbox, which stops propagation below
                        onClick={() => props.onEdit(song)}
                      >
                        <td className={selectionCell('p-inside-sm text-center w-12')}>
                          <RowSelectionCheckbox
                            checked={props.selectedSongs.has(song.uid)}
                            onChange={() => props.toggleSelectSong(song.uid)}
                            label={songLabel(song)}
                            disabled={props.loading}
                          />
                        </td>
                        <td className="p-inside-sm align-middle max-w-xs truncate" title={song.artist}>{song.artist}</td>
                        <td className="p-inside-sm align-middle max-w-sm truncate" title={song.title}>{song.title}</td>
                        <td className="p-inside-sm pr-inside-lg align-middle text-right whitespace-nowrap w-px">
                          {!props.instrumentFilter ? 'Select instrument'
                            : <LastPlayedValue unknown={props.unknownPlays.has(song.uid)} value={props.formatLastPlayed(props.getLastPlayedForSong(song.uid))} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {selectionBar}
        </div>
      </div>
    </Page>
  );
}

// #98: why the list is empty, with a way out of filters (the sidebar may be collapsed). A
// songlist with no song at all gets the page's own empty screen, not this list.
function emptyListMessage(hasActiveFilters: boolean, hasSearch: boolean): string {
  if (hasActiveFilters) return 'No songs match your filters.';
  if (hasSearch) return 'No songs match your search.';
  return 'No songs saved.';
}

import { NO_INSTRUMENT } from '../utils/songFilters';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { Card } from './Card';
import { Disclosure, DisclosureHeader } from './Disclosure';
import FiltersDisclosureButton from './FiltersDisclosureButton';
import { ADD_CONTROL, ADD_GLYPH } from './addControl';
import { Field } from './Field';
import { Select, type SelectOption } from './Select';
import { Combobox } from './Combobox';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from './PlaylistsLoadMessage';
import { matchesTyped } from '../utils/comboboxOptions';
import { SectionTitle } from './Section';
import { CloseButton } from './CloseButton';
import { ICON_BUTTON_RAISED_ROUND } from './iconButton';
import { Notice } from './Notice';
import { SidebarIcon } from './SidebarIcon';
import { SectionDragHandle, SortableFilterSections, SortableSection } from './SortableFilterSections';
import {
  FILTER_SECTION_IDS,
  FILTER_SECTION_TITLES,
  sectionWaitingReason,
  type FilterSectionId,
} from '../utils/filterSections';
import { cn } from '../utils/cn';
import { keyOptions, modeOptions, timeSignatureOptions } from '../utils/songFieldOptions';

// A section's own "Clear" (#290), shown only while the section filters: the section's title
// already says what it clears; a screen reader hears "Clear Genre".
function ClearSection({ id, onClear }: { id: FilterSectionId; onClear: () => void }) {
  return (
    <button type="button" className="btn-secondary btn-sm" aria-label={`Clear ${FILTER_SECTION_TITLES[id]}`} onClick={onClear}>
      Clear
    </button>
  );
}

// The small caption above a filter's control.
const FILTER_LABEL = 'mb-between-sm text-xs font-semibold text-text-muted';

// A filter's menu under its caption (#302): the caption is also the menu's accessible name, and
// its "All …" option (`all`) is a real choice that removes the filter.
function FilterSelect({ label, all, value, onValueChange, options }: {
  label: string;
  all: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly (string | SelectOption)[];
}) {
  return (
    <>
      <div className={FILTER_LABEL}>{label}</div>
      <Select aria-label={label} size="sm" value={value} onValueChange={onValueChange} options={options} emptyLabel={all} />
    </>
  );
}

// #370: the playlist filter is a field you type in — a Songlist can hold many playlists, and a
// menu only jumps to a name's first letters. It holds one playlist: the field shows its name, or
// "All playlists" when none; focused, the list opens on every playlist and narrows to the ones
// whose name holds what's typed. Leaving without a pick (Escape, a click away) puts the chosen
// name back; Clear, under it, goes back to all.
function PlaylistFilter({ playlists, loadStatus, onRetry, value, onValueChange }: {
  playlists: ReadonlyArray<{ uid: string; name: string }>;
  loadStatus: PlaylistsLoadStatus;
  onRetry: () => void;
  value: string;
  onValueChange: (uid: string) => void;
}) {
  const label = 'Filter by playlist';
  const chosen = playlists.find(p => p.uid === value)?.name ?? '';
  // null: not typing — the field shows the chosen playlist and the list every one.
  const [typing, setTyping] = useState<string | null>(null);
  const typed = (typing ?? '').trim();
  const options = playlists
    .filter(p => matchesTyped(p.name, typed))
    .map(p => ({ value: p.uid, label: p.name }));
  // A filter restored from the browser, its playlist not known yet: never "All playlists" over a
  // filtered list (#370).
  const placeholder = !value || chosen ? 'All playlists'
    : loadStatus === 'failed' ? 'Playlists not loaded' : 'Loading…';
  const emptyMessage = playlists.length === 0 && loadStatus !== 'loaded'
    ? <PlaylistsLoadMessage status={loadStatus} onRetry={onRetry} />
    : playlists.length === 0 ? 'No playlists yet' : 'No playlist matches';
  return (
    <>
      <div className={FILTER_LABEL}>{label}</div>
      <Combobox
        aria-label={label}
        placeholder={placeholder}
        className="text-sm"
        value={typing ?? chosen}
        onValueChange={setTyping}
        options={options}
        onPick={option => { onValueChange(option.value); setTyping(null); }}
        openOnFocus
        spellCheck={false}
        // Focused, the name is selected: typing replaces it rather than adding to it.
        onFocus={e => e.currentTarget.select()}
        // Pressed again with the cursor already in (after a pick, or Escape): select it again. On
        // the press, not the click: Chrome puts the caret under the pointer after the click.
        onMouseDown={e => {
          if (typing !== null || document.activeElement !== e.currentTarget) return;
          e.preventDefault();
          e.currentTarget.select();
        }}
        // Leaving without a pick, or Escape, puts the chosen name back: what is typed only searches.
        onBlur={() => setTyping(null)}
        onKeyDown={e => { if (e.key === 'Escape') setTyping(null); }}
        emptyMessage={emptyMessage}
      />
    </>
  );
}

// The difficulty and capo filters hold a number; their menu, a string ('' for none).
const toMenuValue = (n: number | '') => (n === '' ? '' : String(n));
const fromMenuValue = (v: string): number | '' => (v === '' ? '' : Number(v));

// #341: in the "Customize filters" mode every section folds to its title.
const CustomizingContext = createContext(false);

// A filter section: a nested card (a card inside the sidebar's card, #283) holding a disclosure
// (its header, its body when open).
function FilterSection({ children, ...disclosure }: ComponentProps<typeof Disclosure>) {
  const customizing = useContext(CustomizingContext);
  return (
    <Card tone="nested" padding="none">
      <Disclosure {...disclosure} folded={customizing}>{children}</Disclosure>
    </Card>
  );
}

export interface SongsSidebarProps {
  // UI state
  mobileFiltersOpen: boolean;
  setMobileFiltersOpen: (o: boolean) => void;
  /** The mobile toggle's "Filters · N" (the active-filter chips, #195). */
  activeFilterCount: number;
  sidebarExpanded: boolean;
  setSidebarExpanded: (e: boolean) => void;
  filtersAccordionOpen: boolean;
  setFiltersAccordionOpen: (o: boolean) => void;
  playlistAccordionOpen: boolean;
  setPlaylistAccordionOpen: (o: boolean) => void;
  tuningAccordionOpen: boolean;
  setTuningAccordionOpen: (o: boolean) => void;
  difficultyAccordionOpen: boolean;
  setDifficultyAccordionOpen: (o: boolean) => void;
  capoAccordionOpen: boolean;
  setCapoAccordionOpen: (o: boolean) => void;
  techniqueAccordionOpen: boolean;
  setTechniqueAccordionOpen: (o: boolean) => void;
  genreAccordionOpen: boolean;
  setGenreAccordionOpen: (o: boolean) => void;
  keyAccordionOpen: boolean;
  setKeyAccordionOpen: (o: boolean) => void;
  bpmAccordionOpen: boolean;
  setBpmAccordionOpen: (o: boolean) => void;
  pitchAccordionOpen: boolean;
  setPitchAccordionOpen: (o: boolean) => void;
  timeSignatureAccordionOpen: boolean;
  setTimeSignatureAccordionOpen: (o: boolean) => void;
  modeAccordionOpen: boolean;
  setModeAccordionOpen: (o: boolean) => void;
  languageAccordionOpen: boolean;
  setLanguageAccordionOpen: (o: boolean) => void;

  // Filter values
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

  // Filter setters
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

  // Data
  playlists: Array<{ uid: string; name: string; songUids?: string[] }>;
  playlistsLoadStatus: PlaylistsLoadStatus;
  onRetryPlaylists: () => void;
  myInstruments: Array<{ uid: string; type?: string; name: string }>;
  instrumentTypeOptions: string[];
  tuningFilterOptions: Array<{ value: string; label: string }>;
  genreOptions: string[];
  availableTechniqueFilters: string[];
  languageFilterOptions: string[];
  showTuningFilters: boolean;
  /** #185: which filter sections to show, in order (default: all, historical order). */
  sections?: readonly FilterSectionId[];
  /** #198: the layout controls. Without them the sidebar has no "Customize filters" mode. */
  layout?: {
    onRemove: (id: FilterSectionId) => void;
    onAdd: (id: FilterSectionId) => void;
    onReset: () => void;
    /** #199: drop `id` where `overId` is. */
    onMove: (id: FilterSectionId, overId: FilterSectionId) => void;
    saveFailed: boolean;
    onRetrySave: () => void;
  };
}

export default function SongsSidebar(props: SongsSidebarProps) {
  const { layout } = props;
  const hiddenTitleId = useId();
  // #341: at rest the sidebar only filters; "Customize filters" shows the layout controls.
  const [customizing, setCustomizing] = useState(false);
  const dragging = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  // Where the focus goes after the next render (#290 review): the button pressed (the mode's
  // button, a chip, a ✕) is gone, so the focus moves on instead of falling to the page.
  const focusNext = useRef<string | null>(null); // a selector inside the sidebar
  useEffect(() => {
    if (!focusNext.current) return;
    content.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  });
  // "Done" on entering, "Customize filters" on leaving.
  const DONE = '[data-focus-key="done"]';
  const setMode = (on: boolean) => { focusNext.current = on ? DONE : '[data-focus-key="customize"]'; setCustomizing(on); };
  // Escape in the sidebar leaves the mode, unless it is cancelling a keyboard move (dnd-kit
  // listens on the window, after this).
  const onKeyDown = (e: KeyboardEvent) => {
    if (customizing && e.key === 'Escape' && !e.defaultPrevented && !dragging.current) setMode(false);
  };
  // #185: the ⋮⋮ handle on the left of the section name, its ✕ on the right. Removing or adding
  // moves the focus to the next control of the same kind, else the previous one, else "Done".
  const editing = Boolean(layout) && customizing;
  const focusAfter = (ids: readonly FilterSectionId[], id: FilterSectionId, selector: (next: FilterSectionId) => string) => {
    const i = ids.indexOf(id);
    const neighbour = ids[i + 1] ?? ids[i - 1];
    focusNext.current = neighbour ? selector(neighbour) : DONE;
  };
  const removeSection = (id: FilterSectionId) => {
    focusAfter(onScreen, id, next => `[aria-label="Remove ${FILTER_SECTION_TITLES[next]}"]`);
    layout?.onRemove(id);
  };
  const addSection = (id: FilterSectionId) => {
    focusAfter(hidden, id, next => `[data-focus-key="add-${next}"]`);
    layout?.onAdd(id);
  };
  const sectionHandle = (id: FilterSectionId) => editing && <SectionDragHandle id={id} />;
  const sectionRemove = (id: FilterSectionId) =>
    editing && <CloseButton label={`Remove ${FILTER_SECTION_TITLES[id]}`} onClick={() => removeSection(id)} />;
  // #197: each filter section once, by id; the sidebar shows them in `order`.
  const sectionElements: Record<FilterSectionId, ReactNode> = {
    instrument:
          (
          <FilterSection
            lead={sectionHandle('instrument')}
            aside={sectionRemove('instrument')}
            title={FILTER_SECTION_TITLES.instrument}
            open={props.filtersAccordionOpen}
            onToggle={() => props.setFiltersAccordionOpen(!props.filtersAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle space-y-between-md"
          >
            <div>
              <FilterSelect
                label="Song's instrument"
                all="All instruments"
                value={props.instrumentFilter}
                onValueChange={props.setInstrumentFilter}
                options={[{ value: NO_INSTRUMENT, label: 'No instrument' }, ...props.instrumentTypeOptions]}
              />
            </div>

            <div>
              <FilterSelect
                label="My instrument"
                all="All my instruments"
                value={props.myInstrumentFilter}
                onValueChange={props.setMyInstrumentFilter}
                options={props.myInstruments.map(mi => ({ value: mi.uid, label: mi.type ? `${mi.type} - ${mi.name}` : mi.name }))}
              />
            </div>

            {(props.instrumentFilter || props.myInstrumentFilter || props.instrumentDifficultyFilter !== '') && (
              <div className="pt-inside-sm">
                <ClearSection
                  id="instrument"
                  onClear={() => {
                    props.setInstrumentFilter('');
                    props.setMyInstrumentFilter('');
                    props.setInstrumentDifficultyFilter('');
                  }}
                />
              </div>
            )}
          </FilterSection>
          ),
    playlist:
          (
          <FilterSection
            lead={sectionHandle('playlist')}
            aside={sectionRemove('playlist')}
            title={FILTER_SECTION_TITLES.playlist}
            open={props.playlistAccordionOpen}
            onToggle={() => props.setPlaylistAccordionOpen(!props.playlistAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle space-y-between-md"
          >
            <PlaylistFilter
              playlists={props.playlists}
              loadStatus={props.playlistsLoadStatus}
              onRetry={props.onRetryPlaylists}
              value={props.playlistFilter}
              onValueChange={props.setPlaylistFilter}
            />
            {props.playlistFilter && (
              <div className="pt-inside-xs">
                <ClearSection id="playlist" onClear={() => props.setPlaylistFilter('')} />
              </div>
            )}
          </FilterSection>
          ),
    difficulty:
          props.instrumentFilter && props.instrumentFilter !== NO_INSTRUMENT && (
            <FilterSection
              lead={sectionHandle('difficulty')}
            aside={sectionRemove('difficulty')}
              title={FILTER_SECTION_TITLES.difficulty}
              open={props.difficultyAccordionOpen}
              onToggle={() => props.setDifficultyAccordionOpen(!props.difficultyAccordionOpen)}
              bodyClassName="p-inside-lg border-t border-border-subtle"
            >
              <FilterSelect
                label="Filter by difficulty (max)"
                all="All difficulties"
                value={toMenuValue(props.instrumentDifficultyFilter)}
                onValueChange={v => props.setInstrumentDifficultyFilter(fromMenuValue(v))}
                options={[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: `Up to ${n} ★` }))}
              />
            </FilterSection>
          ),
    capo:
          props.instrumentFilter === 'Guitar' && (
            <FilterSection
              lead={sectionHandle('capo')}
            aside={sectionRemove('capo')}
              title={FILTER_SECTION_TITLES.capo}
              open={props.capoAccordionOpen}
              onToggle={() => props.setCapoAccordionOpen(!props.capoAccordionOpen)}
              bodyClassName="p-inside-lg border-t border-border-subtle"
            >
              <FilterSelect
                label="Filter by capo"
                all="All capo positions"
                value={toMenuValue(props.capoFilter)}
                onValueChange={v => props.setCapoFilter(fromMenuValue(v))}
                options={Array.from({ length: 12 }, (_, idx) => idx + 1).map(n => ({ value: String(n), label: `Capo ${n}` }))}
              />
            </FilterSection>
          ),
    tuning:
          props.showTuningFilters && (
            <FilterSection
              lead={sectionHandle('tuning')}
            aside={sectionRemove('tuning')}
              title={FILTER_SECTION_TITLES.tuning}
              open={props.tuningAccordionOpen}
              onToggle={() => props.setTuningAccordionOpen(!props.tuningAccordionOpen)}
              bodyClassName="p-inside-lg border-t border-border-subtle"
            >
              {props.tuningFilterOptions.length === 0 ? (
                <>
                  <div className={FILTER_LABEL}>Filter by tuning</div>
                  <p className="text-sm text-text-muted">No tunings available for {props.instrumentFilter}.</p>
                </>
              ) : (
                <FilterSelect
                  label="Filter by tuning"
                  all="All tunings"
                  value={props.tuningFilter}
                  onValueChange={props.setTuningFilter}
                  options={props.tuningFilterOptions}
                />
              )}
            </FilterSection>
          ),
    technique:
          props.instrumentFilter && props.instrumentFilter !== NO_INSTRUMENT && (
            <FilterSection
              lead={sectionHandle('technique')}
            aside={sectionRemove('technique')}
              title={FILTER_SECTION_TITLES.technique}
              open={props.techniqueAccordionOpen}
              onToggle={() => props.setTechniqueAccordionOpen(!props.techniqueAccordionOpen)}
              bodyClassName="p-inside-lg border-t border-border-subtle"
            >
              <div className={FILTER_LABEL}>Filter by technique</div>
              {props.availableTechniqueFilters.length === 0 ? (
                <p className="text-sm text-text-muted">No techniques available for {props.instrumentFilter}.</p>
              ) : (
                <>
                  <div className="flex flex-col gap-between-sm">
                    {props.availableTechniqueFilters.map(tech => (
                      <label key={tech} className="inline-flex items-center gap-between-sm text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={props.technicianFilters.has(tech)}
                          onChange={() => props.toggleTechniqueFilter(tech)}
                        />
                        <span className="cursor-pointer">{tech}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-between-md">
                    <div className={cn(FILTER_LABEL, 'mb-between-xs')}>Match mode</div>
                    <div className="flex items-center gap-between-md">
                      <label className="inline-flex items-center gap-between-xs text-xs cursor-pointer">
                        <input
                          type="radio"
                          name="technique-match-mode"
                          value="all"
                          className="h-3 w-3"
                          checked={props.techniqueMatchMode === 'all'}
                          onChange={() => props.setTechniqueMatchMode('all')}
                        />
                        <span>All</span>
                      </label>
                      <label className="inline-flex items-center gap-between-xs text-xs cursor-pointer">
                        <input
                          type="radio"
                          name="technique-match-mode"
                          value="any"
                          className="h-3 w-3"
                          checked={props.techniqueMatchMode === 'any'}
                          onChange={() => props.setTechniqueMatchMode('any')}
                        />
                        <span>Any</span>
                      </label>
                    </div>
                  </div>
                  {props.technicianFilters.size > 0 && (
                    <div className="mt-between-md">
                      <ClearSection id="technique" onClear={props.clearTechniqueFilters} />
                    </div>
                  )}
                </>
              )}
            </FilterSection>
          ),
    genre:
          (
          <FilterSection
            lead={sectionHandle('genre')}
            aside={sectionRemove('genre')}
            title={FILTER_SECTION_TITLES.genre}
            open={props.genreAccordionOpen}
            onToggle={() => props.setGenreAccordionOpen(!props.genreAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle"
          >
            {props.genreOptions.length === 0 ? (
              <div className="text-xs text-text-subtle">
                No genres available in the songs
              </div>
            ) : (
              <>
                <div className={FILTER_LABEL}>Filter by genre</div>
                <div className="grid grid-cols-2 gap-between-sm text-sm">
                  {props.genreOptions.map(genre => (
                    <label key={genre} className="inline-flex items-center gap-between-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={props.genreFilters.has(genre)}
                        onChange={() => props.toggleGenreFilter(genre)}
                      />
                      <span className="truncate">{genre}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-between-md">
                  <div className={cn(FILTER_LABEL, 'mb-between-xs')}>Match mode</div>
                  <div className="flex items-center gap-between-md">
                    <label className="inline-flex items-center gap-between-xs text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="genre-match-mode"
                        value="all"
                        className="h-3 w-3"
                        checked={props.genreMatchMode === 'all'}
                        onChange={() => props.setGenreMatchMode('all')}
                      />
                      <span>All</span>
                    </label>
                    <label className="inline-flex items-center gap-between-xs text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="genre-match-mode"
                        value="any"
                        className="h-3 w-3"
                        checked={props.genreMatchMode === 'any'}
                        onChange={() => props.setGenreMatchMode('any')}
                      />
                      <span>Any</span>
                    </label>
                  </div>
                </div>
                {props.genreFilters.size > 0 && (
                  <div className="mt-between-md">
                    <ClearSection id="genre" onClear={props.clearGenreFilters} />
                  </div>
                )}
              </>
            )}
          </FilterSection>
          ),
    language:
          (
          <FilterSection
            lead={sectionHandle('language')}
            aside={sectionRemove('language')}
            title={<>
              {FILTER_SECTION_TITLES.language}
              {props.languageFilters.size > 0 && (
                <span className="ml-between-sm text-xs text-info">
                  ({props.languageFilters.size} selected)
                </span>
              )}
            </>}
            open={props.languageAccordionOpen}
            onToggle={() => props.setLanguageAccordionOpen(!props.languageAccordionOpen)}
            bodyClassName="p-inside-lg space-y-between-sm max-h-80 overflow-y-auto"
          >
            {props.languageFilterOptions.length === 0 ? (
              <p className="text-xs text-text-subtle">No languages available</p>
            ) : (
              <>
                <div className="space-y-between-sm">
                  {props.languageFilterOptions.map(language => (
                    <label key={language} className="flex items-center gap-between-sm text-sm cursor-pointer hover:bg-surface-hover p-inside-xs rounded-sm motion-safe:transition">
                      <input
                        type="checkbox"
                        checked={props.languageFilters.has(language)}
                        onChange={() => props.toggleLanguageFilter(language)}
                        className="cursor-pointer"
                      />
                      <span className="text-text-muted">{language}</span>
                    </label>
                  ))}
                </div>
                {props.languageFilters.size > 1 && (
                  <div className="mt-between-md pt-inside-md border-t border-border">
                    <div className="mb-between-sm text-xs text-text-muted">Match mode:</div>
                    <div className="flex gap-between-md">
                      <label className="flex items-center gap-between-xs text-sm cursor-pointer">
                        <input
                          type="radio"
                          name="languageMatchMode"
                          value="any"
                          checked={props.languageMatchMode === 'any'}
                          onChange={() => props.setLanguageMatchMode('any')}
                        />
                        <span className="text-text-muted">Any</span>
                      </label>
                      <label className="flex items-center gap-between-xs text-sm cursor-pointer">
                        <input
                          type="radio"
                          name="languageMatchMode"
                          value="all"
                          checked={props.languageMatchMode === 'all'}
                          onChange={() => props.setLanguageMatchMode('all')}
                        />
                        <span className="text-text-muted">All</span>
                      </label>
                    </div>
                  </div>
                )}
              </>
            )}
            {props.languageFilters.size > 0 && (
              <div className="mt-between-md">
                <ClearSection id="language" onClear={props.clearLanguageFilters} />
              </div>
            )}
          </FilterSection>
          ),
    key:
          (
          <FilterSection
            lead={sectionHandle('key')}
            aside={sectionRemove('key')}
            title={FILTER_SECTION_TITLES.key}
            open={props.keyAccordionOpen}
            onToggle={() => props.setKeyAccordionOpen(!props.keyAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle"
          >
            <FilterSelect
              label="Filter by key"
              all="All keys"
              value={props.keyFilter}
              onValueChange={props.setKeyFilter}
              options={keyOptions}
            />
          </FilterSection>
          ),
    mode:
          (
          <FilterSection
            lead={sectionHandle('mode')}
            aside={sectionRemove('mode')}
            title={FILTER_SECTION_TITLES.mode}
            open={props.modeAccordionOpen}
            onToggle={() => props.setModeAccordionOpen(!props.modeAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle"
          >
            <FilterSelect
              label="Filter by mode"
              all="All modes"
              value={props.modeFilter}
              onValueChange={props.setModeFilter}
              options={modeOptions}
            />
          </FilterSection>
          ),
    timeSignature:
          (
          <FilterSection
            lead={sectionHandle('timeSignature')}
            aside={sectionRemove('timeSignature')}
            title={FILTER_SECTION_TITLES.timeSignature}
            open={props.timeSignatureAccordionOpen}
            onToggle={() => props.setTimeSignatureAccordionOpen(!props.timeSignatureAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle"
          >
            <FilterSelect
              label="Filter by time signature"
              all="All time signatures"
              value={props.timeSignatureFilter}
              onValueChange={props.setTimeSignatureFilter}
              options={timeSignatureOptions}
            />
          </FilterSection>
          ),
    bpm:
          (
          <FilterSection
            lead={sectionHandle('bpm')}
            aside={sectionRemove('bpm')}
            title={FILTER_SECTION_TITLES.bpm}
            open={props.bpmAccordionOpen}
            onToggle={() => props.setBpmAccordionOpen(!props.bpmAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle"
          >
            <div className={FILTER_LABEL}>Filter by BPM</div>
            <div className="grid grid-cols-2 gap-between-sm">
              <Field label="Min" labelStyle="small" id="bpm-min">
                {control => (
                  <input
                    {...control}
                    type="number"
                    min={1}
                    placeholder="e.g. 90"
                    className="input-base text-sm"
                    value={props.bpmMinFilter}
                    onChange={e => props.setBpmMinFilter(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Max" labelStyle="small" id="bpm-max">
                {control => (
                  <input
                    {...control}
                    type="number"
                    min={1}
                    placeholder="e.g. 140"
                    className="input-base text-sm"
                    value={props.bpmMaxFilter}
                    onChange={e => props.setBpmMaxFilter(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </FilterSection>
          ),
    pitch:
          (
          <FilterSection
            lead={sectionHandle('pitch')}
            aside={sectionRemove('pitch')}
            title={FILTER_SECTION_TITLES.pitch}
            open={props.pitchAccordionOpen}
            onToggle={() => props.setPitchAccordionOpen(!props.pitchAccordionOpen)}
            bodyClassName="p-inside-lg border-t border-border-subtle"
          >
            <div className={FILTER_LABEL}>Filter by pitch standard (Hz)</div>
            <div className="grid grid-cols-2 gap-between-sm">
              <Field label="Min" labelStyle="small" id="pitch-min">
                {control => (
                  <input
                    {...control}
                    type="number"
                    min={400}
                    max={500}
                    placeholder="e.g. 440"
                    className="input-base text-sm"
                    value={props.pitchStandardMinFilter}
                    onChange={e => props.setPitchStandardMinFilter(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Max" labelStyle="small" id="pitch-max">
                {control => (
                  <input
                    {...control}
                    type="number"
                    min={400}
                    max={500}
                    placeholder="e.g. 452"
                    className="input-base text-sm"
                    value={props.pitchStandardMaxFilter}
                    onChange={e => props.setPitchStandardMaxFilter(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </FilterSection>
          ),
  };
  const order = props.sections ?? FILTER_SECTION_IDS;
  const hidden = FILTER_SECTION_IDS.filter(id => !order.includes(id));
  // #343: in the edit mode a section waiting for an instrument is listed too, folded like the
  // others, its reason in grey under its title, so it can be moved or removed. At rest it only
  // shows once it applies.
  const waitingSection = (id: FilterSectionId) => {
    const reason = sectionWaitingReason(id, props);
    return reason && (
      <Card tone="nested" padding="none">
        <DisclosureHeader
          lead={sectionHandle(id)}
          aside={sectionRemove(id)}
          title={<>
            {FILTER_SECTION_TITLES[id]}
            <span className="block text-xs font-normal text-text-subtle">{reason}</span>
          </>}
        />
      </Card>
    );
  };
  const shown = order
    .map(id => [id, sectionElements[id] || (editing && waitingSection(id))] as const)
    .filter(([, el]) => el);
  const onScreen = shown.map(([id]) => id);
  return (
    <Card
      as="aside"
      padding="none"
      id="songs-sidebar"
      className={cn(
        'w-full shrink-0 min-w-12 overflow-hidden motion-safe:transition-all motion-safe:duration-300 lg:sticky lg:top-24',
        props.sidebarExpanded ? 'lg:w-80' : 'lg:w-12',
      )}
      aria-hidden={false}
    >
      {/* Collapsed rail — desktop only (>= lg). Under lg the "Filters" disclosure
          controls visibility, so the sidebar always shows its full content there. */}
      {!props.sidebarExpanded && (
        // A fixed 48 px column (the collapsed rail's width), not the sidebar's: centred in the
        // shrinking sidebar, the button slid in from its middle while it animated (#289).
        <div className="hidden lg:flex w-12 py-inside-sm items-center justify-center">
          <button
            type="button"
            className={ICON_BUTTON_RAISED_ROUND}
            aria-label="Expand sidebar"
            onClick={() => props.setSidebarExpanded(true)}
          >
            <SidebarIcon />
          </button>
        </div>
      )}
      <div ref={content} onKeyDown={onKeyDown} className={cn('p-inside-lg', !props.sidebarExpanded && 'lg:hidden')}>
          {/* The card's first row: on a phone the "Filters · N" toggle heads it (#290), on a
              desktop the collapse button and the title; "Done" at its end in the edit mode. */}
          <div className="flex items-center justify-between">
            <div className="flex flex-1 items-center gap-between-sm">
              <FiltersDisclosureButton
                open={props.mobileFiltersOpen}
                // Closing the filters leaves the edit mode, as collapsing does.
                onToggle={() => { if (props.mobileFiltersOpen) setCustomizing(false); props.setMobileFiltersOpen(!props.mobileFiltersOpen); }}
                activeFilterCount={props.activeFilterCount}
              />
              {/* Before the title (#289): where the expand button stands once collapsed, so
                  collapsing and expanding again need no mouse move. */}
              <button
                type="button"
                className={cn(ICON_BUTTON_RAISED_ROUND, 'hidden lg:inline-flex')}
                aria-label="Collapse sidebar"
                // Collapsing leaves the edit mode (#290 review): nothing stays half-edited, hidden.
                onClick={() => { setCustomizing(false); props.setSidebarExpanded(false); }}
              >
                <SidebarIcon />
              </button>
              {/* The mobile toggle is the title under lg; this one is the desktop's. */}
              <SectionTitle level={3} size="sm" className="hidden lg:block">Filters</SectionTitle>
            </div>
            {/* #341: at the end of the row. ("Clear all" is the active-filter row's, #290.) */}
            {editing && (
              <button data-focus-key="done" type="button" className="btn-secondary" onClick={() => setMode(false)}>
                Done
              </button>
            )}
          </div>
          {/* The gap above sits on the body, so a closed card on a phone stays even. */}
          <div id="songs-filters-body" className={cn(!props.mobileFiltersOpen && 'hidden', 'lg:block mt-between-sm space-y-between-md')}>
          {editing && <p className="text-xs text-text-subtle">Drag ⋮⋮ to reorder, ✕ to hide.</p>}
          {layout?.saveFailed && (
            <Notice tone="error" action={<button type="button" className="btn-secondary" onClick={layout.onRetrySave}>Retry</button>}>
              Couldn't save your filter layout
            </Notice>
          )}
          <CustomizingContext.Provider value={editing}>
          {layout ? (
            <SortableFilterSections
              order={onScreen}
              onMove={layout.onMove}
              onDraggingChange={d => { dragging.current = d; }}
            >
              {shown.map(([id, el]) => <SortableSection key={id} id={id}>{el}</SortableSection>)}
            </SortableFilterSections>
          ) : (
            order.map(id => sectionElements[id] ? <div key={id} data-filter-section={id}>{sectionElements[id]}</div> : null)
          )}
          </CustomizingContext.Provider>
          {layout && !editing && (
            <button data-focus-key="customize" type="button" className="btn-secondary w-full" onClick={() => setMode(true)}>
              Customize filters
            </button>
          )}
          {editing && (
            // #342: the hidden filters, one chip each, then "Reset to default".
            <div className="space-y-between-sm">
              {hidden.length > 0 && (
                <div role="group" aria-labelledby={hiddenTitleId} className="space-y-between-sm">
                  <SectionTitle id={hiddenTitleId} level={3} size="caps">Hidden filters</SectionTitle>
                  <div className="flex flex-wrap gap-between-sm">
                    {hidden.map(id => (
                      <button
                        key={id}
                        type="button"
                        data-focus-key={`add-${id}`}
                        onClick={() => addSection(id)}
                        className={cn(ADD_CONTROL, 'px-inside-md py-inside-xs rounded-lg text-sm')}
                      >
                        <span aria-hidden="true">{ADD_GLYPH}</span><span className="sr-only">Add </span>{FILTER_SECTION_TITLES[id]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button type="button" className="btn-link" onClick={() => layout?.onReset()}>
                Reset to default
              </button>
            </div>
          )}
          </div>
        </div>
    </Card>
  );
}

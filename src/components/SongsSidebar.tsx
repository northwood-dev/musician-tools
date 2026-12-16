import { NO_INSTRUMENT } from '../utils/songFilters';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Card } from './Card';
import { Disclosure } from './Disclosure';
import { Field } from './Field';
import { Select, type SelectOption } from './Select';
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

// #342: a hidden filter's "+ Name" chip in the "Customize filters" mode: the dashed accent
// recipe of Sessions' "+ Add entry", with the fields' radius.
const ADD_CHIP = 'inline-flex items-center gap-between-xs px-inside-md py-inside-xs rounded-lg border-2 border-dashed border-accent-border text-sm font-semibold text-accent-text hover:bg-accent-soft motion-safe:transition-colors';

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
  setTechniqueMatchMode: (m: 'all' | 'any') => void;
  toggleGenreFilter: (g: string) => void;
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
  setLanguageMatchMode: (m: 'all' | 'any') => void;

  // Data
  playlists: Array<{ uid: string; name: string; songUids?: string[] }>;
  myInstruments: Array<{ uid: string; type?: string; name: string }>;
  instrumentTypeOptions: string[];
  tuningFilterOptions: Array<{ value: string; label: string }>;
  genreOptions: string[];
  availableTechniqueFilters: string[];
  languageFilterOptions: string[];
  hasActiveFilters: boolean;
  showTuningFilters: boolean;
  clearAllFilters: () => void;
  /** #185: which filter sections to show, in order (default: all, historical order). */
  sections?: readonly FilterSectionId[];
  /** #198: the layout controls. Without them the sidebar shows no ✕ / + Add filter. */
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
  const customizeButton = useRef<HTMLButtonElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const modeChanged = useRef(false);
  // Focus follows the mode: "Done" on entering, "Customize filters" on leaving (the button
  // pressed is gone).
  useEffect(() => {
    if (!modeChanged.current) return;
    (customizing ? doneButton : customizeButton).current?.focus();
  }, [customizing]);
  const setMode = (on: boolean) => { modeChanged.current = true; setCustomizing(on); };
  // Escape leaves the mode, unless it is cancelling a keyboard move.
  useEffect(() => {
    if (!customizing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || dragging.current) return;
      setMode(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [customizing]);
  // #198: a section added (its chip, #342) opens, ready to use once the edit mode is left.
  const openSection: Record<FilterSectionId, (open: boolean) => void> = {
    instrument: props.setFiltersAccordionOpen,
    playlist: props.setPlaylistAccordionOpen,
    difficulty: props.setDifficultyAccordionOpen,
    capo: props.setCapoAccordionOpen,
    tuning: props.setTuningAccordionOpen,
    technique: props.setTechniqueAccordionOpen,
    genre: props.setGenreAccordionOpen,
    language: props.setLanguageAccordionOpen,
    key: props.setKeyAccordionOpen,
    mode: props.setModeAccordionOpen,
    timeSignature: props.setTimeSignatureAccordionOpen,
    bpm: props.setBpmAccordionOpen,
    pitch: props.setPitchAccordionOpen,
  };
  // #185: the ⋮⋮ handle on the left of the section name, its ✕ on the right.
  const editing = Boolean(layout) && customizing;
  const sectionHandle = (id: FilterSectionId) => editing && <SectionDragHandle id={id} />;
  const sectionRemove = (id: FilterSectionId) =>
    editing && layout && <CloseButton label={`Remove ${FILTER_SECTION_TITLES[id]}`} onClick={() => layout.onRemove(id)} />;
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

            <div className="pt-inside-sm">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  props.setInstrumentFilter('');
                  props.setMyInstrumentFilter('');
                  props.setInstrumentDifficultyFilter('');
                }}
              >
                Clear filters
              </button>
            </div>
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
            <FilterSelect
              label="Filter by playlist"
              all="All playlists"
              value={props.playlistFilter}
              onValueChange={props.setPlaylistFilter}
              options={props.playlists.map(playlist => ({ value: playlist.uid, label: playlist.name }))}
            />
            {props.playlistFilter && (
              <div className="pt-inside-xs">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => props.setPlaylistFilter('')}
                >
                  Clear filter
                </button>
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
                  <div className="mt-between-md">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => props.toggleTechniqueFilter('')}
                    >
                      Clear filters
                    </button>
                  </div>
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
                <div className="mt-between-md">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => props.toggleGenreFilter('')}
                  >
                    Clear filters
                  </button>
                </div>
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
            <div className="mt-between-md">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => props.toggleLanguageFilter('')}
              >
                Clear filters
              </button>
            </div>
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
      <FilterSection
        lead={sectionHandle(id)}
        aside={sectionRemove(id)}
        title={<>
          {FILTER_SECTION_TITLES[id]}
          <span className="block text-xs font-normal text-text-subtle">{reason}</span>
        </>}
        open={false}
        onToggle={() => {}}
      >
        {null}
      </FilterSection>
    );
  };
  const element = (id: FilterSectionId) => sectionElements[id] || (editing && waitingSection(id)) || null;
  const onScreen = order.filter(id => element(id));
  return (
    <Card
      as="aside"
      padding="none"
      id="songs-sidebar"
      className={cn(
        !props.mobileFiltersOpen && 'hidden',
        'lg:block w-full shrink-0 min-w-12 overflow-hidden motion-safe:transition-all motion-safe:duration-300 lg:sticky lg:top-24',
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
      <div className={cn('p-inside-lg space-y-between-md', !props.sidebarExpanded && 'lg:hidden')}>
          {/* On mobile this row only ever holds "Clear all" (the title and the collapse button are
              desktop-only), so hide it entirely when there's nothing to show — no ghost gap. */}
          <div className={cn(props.hasActiveFilters || editing ? 'flex' : 'hidden', 'lg:flex items-center justify-between mb-between-sm')}>
            <div className="flex items-center gap-between-sm">
              {/* Before the title (#289): where the expand button stands once collapsed, so
                  collapsing and expanding again need no mouse move. */}
              <button
                type="button"
                className={cn(ICON_BUTTON_RAISED_ROUND, 'hidden lg:inline-flex')}
                aria-label="Collapse sidebar"
                onClick={() => props.setSidebarExpanded(false)}
              >
                <SidebarIcon />
              </button>
              {/* Redundant with the mobile "Filters" disclosure button; keep it only as the
                  static sidebar title on desktop (>= lg). */}
              <SectionTitle level={3} size="sm" className="hidden lg:block">Filters</SectionTitle>
              {props.hasActiveFilters && !editing && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={props.clearAllFilters}
                >
                  Clear all
                </button>
              )}
            </div>
            {/* #341: at the end of the row, in place of "Clear all". */}
            {editing && (
              <button ref={doneButton} type="button" className="btn-secondary" onClick={() => setMode(false)}>
                Done
              </button>
            )}
          </div>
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
              {onScreen.map(id => <SortableSection key={id} id={id}>{element(id)}</SortableSection>)}
            </SortableFilterSections>
          ) : (
            order.map(id => sectionElements[id] ? <div key={id} data-filter-section={id}>{sectionElements[id]}</div> : null)
          )}
          </CustomizingContext.Provider>
          {layout && !editing && (
            <button ref={customizeButton} type="button" className="btn-secondary w-full" onClick={() => setMode(true)}>
              Customize filters
            </button>
          )}
          {editing && layout && (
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
                        onClick={() => { layout.onAdd(id); openSection[id](true); }}
                        className={ADD_CHIP}
                      >
                        <span aria-hidden="true">+</span><span className="sr-only">Add </span>{FILTER_SECTION_TITLES[id]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button type="button" className="btn-link" onClick={layout.onReset}>
                Reset to default
              </button>
            </div>
          )}
        </div>
    </Card>
  );
}

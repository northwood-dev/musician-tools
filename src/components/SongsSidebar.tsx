import { NO_INSTRUMENT } from '../utils/songFilters';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Card } from './Card';
import { Disclosure } from './Disclosure';
import { Field } from './Field';
import { SectionTitle } from './Section';
import { CloseButton } from './CloseButton';
import { Notice } from './Notice';
import { Panel } from './Panel';
import { SectionDragHandle, SortableFilterSections, SortableSection } from './SortableFilterSections';
import { useDismissablePanel } from '../hooks/useDismissablePanel';
import {
  FILTER_SECTION_IDS,
  FILTER_SECTION_TITLES,
  sectionWaitingReason,
  type FilterSectionId,
} from '../utils/filterSections';
import { cn } from '../utils/cn';

// The small caption above a filter's control.
const FILTER_LABEL = 'mb-between-sm text-xs font-semibold text-text-muted';

// A filter section: a nested card (a card inside the sidebar's card, #283) holding a disclosure
// (its header, its body when open).
function FilterSection({ children, ...disclosure }: ComponentProps<typeof Disclosure>) {
  return (
    <Card tone="nested" padding="none">
      <Disclosure {...disclosure}>{children}</Disclosure>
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
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenu = useDismissablePanel({ open: addMenuOpen, onClose: () => setAddMenuOpen(false) });
  // #198: a section added from "+ Add filter" opens, ready to use.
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
  const sectionHandle = (id: FilterSectionId) => layout && <SectionDragHandle id={id} />;
  const sectionRemove = (id: FilterSectionId) =>
    layout && <CloseButton label={`Remove ${FILTER_SECTION_TITLES[id]}`} onClick={() => layout.onRemove(id)} />;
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
              <div className={FILTER_LABEL}>Song's instrument</div>
              <select
                value={props.instrumentFilter}
                onChange={(e) => props.setInstrumentFilter(e.target.value)}
                className="input-base text-sm"
              >
                <option value="">All instruments</option>
                <option value={NO_INSTRUMENT}>No instrument</option>
                {props.instrumentTypeOptions.map(inst => (
                  <option key={inst} value={inst}>{inst}</option>
                ))}
              </select>
            </div>

            <div>
              <div className={FILTER_LABEL}>My instrument</div>
              <select
                value={props.myInstrumentFilter}
                onChange={(e) => props.setMyInstrumentFilter(e.target.value)}
                className="input-base text-sm"
              >
                <option value="">All my instruments</option>
                {props.myInstruments.map(mi => (
                  <option key={mi.uid} value={mi.uid}>{mi.type ? `${mi.type} - ${mi.name}` : mi.name}</option>
                ))}
              </select>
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
            <div className={FILTER_LABEL}>Filter by playlist</div>
            <select
              className="input-base text-sm"
              value={props.playlistFilter}
              onChange={e => props.setPlaylistFilter(e.target.value)}
            >
              <option value="">All playlists</option>
              {props.playlists.map(playlist => (
                <option key={playlist.uid} value={playlist.uid}>{playlist.name}</option>
              ))}
            </select>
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
              <div className={FILTER_LABEL}>Filter by difficulty (max)</div>
              <select
                value={props.instrumentDifficultyFilter === '' ? '' : props.instrumentDifficultyFilter}
                onChange={(e) => {
                  const val = e.target.value === '' ? '' : Number(e.target.value);
                  props.setInstrumentDifficultyFilter(val as number | '');
                }}
                className="input-base text-sm"
              >
                <option value="">All difficulties</option>
                {[1,2,3,4,5].map(n => (
                  <option key={n} value={n}>{`Up to ${n} ★`}</option>
                ))}
              </select>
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
              <div className={FILTER_LABEL}>Filter by capo</div>
              <select
                value={props.capoFilter === '' ? '' : props.capoFilter}
                onChange={(e) => {
                  const val = e.target.value === '' ? '' : Number(e.target.value);
                  props.setCapoFilter(val as number | '');
                }}
                className="input-base text-sm"
              >
                <option value="">All capo positions</option>
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map(n => (
                  <option key={n} value={n}>{`Capo ${n}`}</option>
                ))}
              </select>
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
              <div className={FILTER_LABEL}>Filter by tuning</div>
              {props.tuningFilterOptions.length === 0 ? (
                <p className="text-sm text-text-muted">No tunings available for {props.instrumentFilter}.</p>
              ) : (
                <select
                  className="input-base text-sm"
                  value={props.tuningFilter}
                  onChange={e => props.setTuningFilter(e.target.value)}
                >
                  <option value="">All tunings</option>
                  {props.tuningFilterOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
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
                          className="h-4 w-4 accent-accent-control"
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
                        className="h-4 w-4 accent-accent-control"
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
                        className="w-4 h-4 rounded-sm border-border-strong focus:ring-2 focus:ring-focus-ring accent-accent-control"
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
                          className="w-3 h-3 focus:ring-2 focus:ring-focus-ring accent-accent-control"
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
                          className="w-3 h-3 focus:ring-2 focus:ring-focus-ring accent-accent-control"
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
            <div className={FILTER_LABEL}>Filter by key</div>
            <select
              className="input-base text-sm"
              value={props.keyFilter}
              onChange={e => props.setKeyFilter(e.target.value)}
            >
              <option value="">All keys</option>
              <option value="C">C</option>
              <option value="C#">C#</option>
              <option value="Db">Db</option>
              <option value="D">D</option>
              <option value="Eb">Eb</option>
              <option value="E">E</option>
              <option value="F">F</option>
              <option value="F#">F#</option>
              <option value="Gb">Gb</option>
              <option value="G">G</option>
              <option value="Ab">Ab</option>
              <option value="A">A</option>
              <option value="Bb">Bb</option>
              <option value="B">B</option>
            </select>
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
            <div className={FILTER_LABEL}>Filter by mode</div>
            <select
              className="input-base text-sm"
              value={props.modeFilter}
              onChange={e => props.setModeFilter(e.target.value)}
            >
              <option value="">All modes</option>
              <option value="Major">Major</option>
              <option value="Minor">Minor</option>
              <option value="Dorian">Dorian</option>
              <option value="Phrygian">Phrygian</option>
              <option value="Lydian">Lydian</option>
              <option value="Mixolydian">Mixolydian</option>
              <option value="Aeolian">Aeolian</option>
              <option value="Locrian">Locrian</option>
              <option value="Other">Other</option>
            </select>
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
            <div className={FILTER_LABEL}>Filter by time signature</div>
            <select
              className="input-base text-sm"
              value={props.timeSignatureFilter}
              onChange={e => props.setTimeSignatureFilter(e.target.value)}
            >
              <option value="">All time signatures</option>
              <option value="2/4">2/4</option>
              <option value="3/4">3/4</option>
              <option value="4/4">4/4</option>
              <option value="5/4">5/4</option>
              <option value="6/8">6/8</option>
              <option value="7/8">7/8</option>
              <option value="9/8">9/8</option>
              <option value="12/8">12/8</option>
              <option value="5/8">5/8</option>
              <option value="7/4">7/4</option>
              <option value="3/8">3/8</option>
              <option value="Other">Other</option>
            </select>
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
  const waitingReason = (id: FilterSectionId) => sectionWaitingReason(id, props);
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
        <div className="hidden lg:flex p-inside-sm items-center justify-center">
          <button
            type="button"
            className="btn-secondary btn-sm"
            aria-label="Expand sidebar"
            onClick={() => props.setSidebarExpanded(true)}
          >
            »
          </button>
        </div>
      )}
      <div className={cn('p-inside-lg space-y-between-md', !props.sidebarExpanded && 'lg:hidden')}>
          {/* On mobile this row only ever holds "Clear all" (the title and «-collapse are
              desktop-only), so hide it entirely when there's nothing to show — no ghost gap. */}
          <div className={cn(props.hasActiveFilters ? 'flex' : 'hidden', 'lg:flex items-center justify-between mb-between-sm')}>
            <div className="flex items-center gap-between-sm">
              {/* Redundant with the mobile "Filters" disclosure button; keep it only as the
                  static sidebar title on desktop (>= lg). */}
              <SectionTitle level={3} size="sm" className="hidden lg:block">Filters</SectionTitle>
              {props.hasActiveFilters && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={props.clearAllFilters}
                >
                  Clear all
                </button>
              )}
            </div>
            <button
              type="button"
              className="hidden lg:inline-flex btn-secondary btn-sm"
              aria-label="Collapse sidebar"
              onClick={() => props.setSidebarExpanded(false)}
            >
              «
            </button>
          </div>
          {layout?.saveFailed && (
            <Notice tone="error" action={<button type="button" className="btn-secondary btn-sm" onClick={layout.onRetrySave}>Retry</button>}>
              Couldn't save your filter layout
            </Notice>
          )}
          {layout ? (
            <SortableFilterSections order={order.filter(id => sectionElements[id])} onMove={layout.onMove}>
              {order.map(id => sectionElements[id] ? <SortableSection key={id} id={id}>{sectionElements[id]}</SortableSection> : null)}
            </SortableFilterSections>
          ) : (
            order.map(id => sectionElements[id] ? <div key={id} data-filter-section={id}>{sectionElements[id]}</div> : null)
          )}
          {layout && (
            <div>
              <button
                ref={addMenu.buttonRef}
                type="button"
                className="btn-secondary btn-sm w-full"
                aria-expanded={addMenuOpen}
                aria-controls={addMenu.panelId}
                onClick={() => setAddMenuOpen(o => !o)}
              >
                + Add filter
              </button>
              {addMenuOpen && (
                <Panel panel={addMenu} inline>
                  <div role="group" aria-label="Add a filter">
                    {hidden.length === 0 && (
                      <p className="px-inside-lg py-inside-sm text-sm text-text-subtle">Every filter is already shown.</p>
                    )}
                    {hidden.map(id => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => { layout.onAdd(id); openSection[id](true); setAddMenuOpen(false); }}
                        className="block w-full text-left px-inside-lg py-inside-sm text-sm text-text-muted hover:bg-surface-hover hover:text-accent-text motion-safe:transition-colors"
                      >
                        {FILTER_SECTION_TITLES[id]}
                        {waitingReason(id) && (
                          <span className="block text-xs text-text-subtle">{waitingReason(id)}</span>
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-border-subtle px-inside-lg pt-inside-sm pb-inside-xs">
                    <button type="button" className="btn-link" onClick={() => { layout.onReset(); setAddMenuOpen(false); }}>
                      Reset to default
                    </button>
                  </div>
                </Panel>
              )}
            </div>
          )}
        </div>
    </Card>
  );
}

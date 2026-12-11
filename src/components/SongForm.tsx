import { useEffect, useRef, useState, useMemo } from 'react';
import type React from 'react';
import type { CatalogSuggestion, CreateSongDTO, Song } from '../services/songService';
import type { SongPlay } from '../services/songPlayService';
import { instrumentTypeOptions, instrumentTechniquesMap } from '../constants/instrumentTypes';
import SongFormInstruments from './SongFormInstruments';
import { parseDurationToSeconds, formatSecondsToMmss } from '../utils/duration';
import { DuplicateBanner } from './DuplicateBanner';
// Shared option lists (story 19.5) — single source used by the Catalog curator form too.
import { keyOptions, timeSignatureOptions, modeOptions, genreOptions, languageOptions } from '../utils/songFieldOptions';
import { handleComboKeyDown, useScrollHighlightIntoView, comboboxInputAria, comboboxOptionAria } from '../utils/comboboxKeyboard';
import { AutocompleteInput } from './AutocompleteInput';
import { StreamingLinksEditor } from './StreamingLinksEditor';
import type { StreamingLink } from '../utils/streamingLinks';
import { instrumentsOf } from '../utils/songInstruments';
import { listOf } from '../utils/listOf';
import { RemovableChip } from './Chip';
import { Disclosure } from './Disclosure';
import { songLabel } from '../utils/songLabel';
import { Field } from './Field';
import { cn } from '../utils/cn';
import { Card } from './Card';

// The caption over a group of controls (links, instruments): not a field's own label.
const GROUP_CAPTION = 'block text-sm font-medium text-text-muted mb-between-sm';
// A combobox's dropdown and its options (genres, languages), as in <AutocompleteInput>.
const LISTBOX = 'absolute top-full left-0 right-0 z-50 mt-between-xs rounded-lg border border-border-strong bg-surface-field shadow-overlay max-h-32 overflow-y-auto';
const option = (active: boolean) => cn('w-full text-left px-inside-md py-inside-sm text-text', active && 'bg-accent-soft');
const NO_OPTION = 'px-inside-md py-inside-sm text-sm text-text-subtle';

type Mode = 'add' | 'edit';

type SongFormProps = {
  mode: Mode;
  // #250: a request counter, bumped by the page's "Add a duration": each new value opens Details
  // and puts the cursor in Duration.
  revealDurationRequest?: number;
  form: CreateSongDTO;
  loading: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  onSetDurationSeconds?: (seconds: number | null) => void;
  onToggleGenre: (genre: string) => void;
  onToggleLanguage: (language: string) => void;
  onChangeInstruments: (instruments: string[]) => void;
  onSetTechniques: (techniques: string[]) => void;
  onSetInstrumentDifficulty?: (instrumentType: string, difficulty: number | null) => void;
  onSetMyInstrumentUid: (uid: string | undefined) => void;
  onSetInstrumentTuning?: (instrumentType: string, tuning: string | null) => void;
  onToggleTechnique: (technique: string) => void;
  onSetInstrumentLinksForInstrument?: (instrumentType: string, links: Array<{ label?: string; url: string }>) => void;
  onSetStreamingLinks?: (links: StreamingLink[]) => void;
  onSetCatalogSuggestion?: (value: Exclude<CatalogSuggestion, 'rejected'>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onDelete?: () => void;
  onMarkAsPlayedNow?: (instrumentType: string) => void;
  songPlays?: SongPlay[];
  /** #242: this song's plays didn't load. */
  playsUnknown?: boolean;
  formatLastPlayed?: (dateString: string | undefined) => string;
  myInstruments?: Array<{ uid: string; name: string; type?: string | null }>;
  playlistSlot?: React.ReactNode;
  suggestedAlbums?: string[];
  suggestedArtists?: string[];
  metadataLoading?: boolean;
  metadataSource?: string | null;
  onAutoFillMetadata?: () => Promise<void>;
  // An existing song matching the current title + artist, surfaced live so the
  // user is told before the submit guard blocks — when adding, or when renaming
  // a song into a collision. onEditDuplicate jumps straight to its edit screen.
  duplicate?: Song | null;
  onEditDuplicate?: () => void;
};

const getAvailableTechniques = (instrumentType: string) => {
  if (!instrumentType) return [];
  const list = instrumentTechniquesMap[instrumentType] || [];
  return [...list].sort((a, b) => a.localeCompare(b));
};

export function SongForm(props: SongFormProps) {
  const { mode, form, loading, onChange, onSetDurationSeconds, onChangeInstruments, onSetTechniques, onToggleGenre, onToggleLanguage, onSetInstrumentDifficulty, onSetMyInstrumentUid, onSetInstrumentTuning, onToggleTechnique, onSetInstrumentLinksForInstrument, onSetStreamingLinks, onSetCatalogSuggestion, onSubmit, onDelete, onMarkAsPlayedNow, songPlays, playsUnknown, formatLastPlayed, myInstruments, playlistSlot, suggestedAlbums = [], suggestedArtists = [], metadataLoading = false, metadataSource = null, onAutoFillMetadata, duplicate = null, onEditDuplicate, revealDurationRequest = 0 } = props;
  // Passes only the field so the memo depends on form.instrument alone, not on the whole form.
  const currentInstruments = useMemo(() => instrumentsOf({ instrument: form.instrument }), [form.instrument]);
  const currentTechniques = useMemo(() => Array.isArray(form.technique) ? form.technique : [], [form.technique]);
  const currentGenres = listOf(form.genre);
  const currentLanguages = listOf(form.language);
  const [selectedInstrumentType, setSelectedInstrumentType] = useState('');
  const [expandedInstruments, setExpandedInstruments] = useState<Set<string>>(new Set(currentInstruments));
  const [detailsAccordionOpen, setDetailsAccordionOpen] = useState(false);
  const durationInputRef = useRef<HTMLInputElement>(null);
  const [focusDuration, setFocusDuration] = useState(false);
  useEffect(() => {
    if (!revealDurationRequest) return;
    setDetailsAccordionOpen(true);
    setFocusDuration(true);
  }, [revealDurationRequest]);
  // Second step: the field only exists once Details has rendered open.
  useEffect(() => {
    if (!focusDuration || !detailsAccordionOpen) return;
    durationInputRef.current?.focus();
    setFocusDuration(false);
  }, [focusDuration, detailsAccordionOpen]);
  // Free-text duration ("3:30" or decimal minutes); committed to the form as
  // whole seconds on blur. Kept as local state so the user can type freely.
  const [durationText, setDurationText] = useState(() => formatSecondsToMmss(form.durationSeconds));
  const [durationError, setDurationError] = useState<string | null>(null);
  const lastCommittedSeconds = useRef<number | null>(form.durationSeconds ?? null);
  // Re-seed the text only when the stored value changes from outside (e.g.
  // loading a song for edit, or our own blur commit canonicalising the format).
  useEffect(() => {
    const current = form.durationSeconds ?? null;
    if (current !== lastCommittedSeconds.current) {
      lastCommittedSeconds.current = current;
      setDurationText(formatSecondsToMmss(current));
      setDurationError(null);
    }
  }, [form.durationSeconds]);
  const [genreSearchOpen, setGenreSearchOpen] = useState(false);
  const [genreSearchQuery, setGenreSearchQuery] = useState('');
  const [selectedGenreIndex, setSelectedGenreIndex] = useState(-1);
  const [languageSearchOpen, setLanguageSearchOpen] = useState(false);
  const [languageSearchQuery, setLanguageSearchQuery] = useState('');
  const [selectedLanguageIndex, setSelectedLanguageIndex] = useState(-1);
  // Keep the keyboard-highlighted option scrolled into view in the dropdowns.
  const genreListRef = useRef<HTMLDivElement>(null);
  const languageListRef = useRef<HTMLDivElement>(null);
  // artist/album comboboxes are now the shared <AutocompleteInput> (story 19.11) —
  // their open/highlight state + scroll-into-view live inside that component.
  // removed unused availableTechniques and filteredMyInstruments
  // Only http(s) links reach the bar (#114): React blocks javascript: in an href but not data:, and
  // links stored before #113 were never checked.
  const allInstrumentLinks = Object.entries(form.instrumentLinks || {})
    .flatMap(([type, arr]) => (arr || []).map(l => ({ type, url: l.url, label: l.label })))
    .filter(l => /^https?:\/\//i.test(l.url || ''));

  useEffect(() => {
    // Filter out techniques that are not available for any of the current instruments
    if (currentInstruments.length === 0 && currentTechniques.length > 0) {
      onSetTechniques([]);
      return;
    }

    const allAvailableTechniques = new Set<string>();
    currentInstruments.forEach(inst => {
      const techniques = getAvailableTechniques(inst);
      techniques.forEach(t => allAvailableTechniques.add(t));
    });

    const nextTechniques = currentTechniques.filter(t => allAvailableTechniques.has(t));
    if (nextTechniques.length !== currentTechniques.length) {
      onSetTechniques(nextTechniques);
    }
  }, [currentInstruments, currentTechniques, onSetTechniques]);

  useScrollHighlightIntoView(genreListRef, selectedGenreIndex, genreSearchOpen);
  useScrollHighlightIntoView(languageListRef, selectedLanguageIndex, languageSearchOpen);

  // Lifted so the keyboard handler and the rendered dropdown index the SAME list.
  const filteredGenreOptions = genreOptions.filter(
    g => !currentGenres.includes(g) && g.toLowerCase().includes(genreSearchQuery.toLowerCase()),
  );
  const filteredLanguageOptions = languageOptions.filter(
    language => !currentLanguages.includes(language) && language.toLowerCase().includes(languageSearchQuery.toLowerCase()),
  );

  return (
    <form onSubmit={onSubmit} className="space-y-between-lg">
      {/* Top quick links aggregated from all instruments */}
      {allInstrumentLinks.length > 0 && (
        <>
          <div className={GROUP_CAPTION}>Links</div>
          <div className="flex flex-wrap gap-between-sm">
            {allInstrumentLinks.map((lnk) => (
              // A real link (#114): opens in a new tab with no handle on the app (noopener).
              <a
                key={`quick-link-${lnk.url}-${lnk.label ?? ''}`}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary btn-sm"
                title={`${lnk.label || lnk.url} • ${lnk.type}`}
              >
                <span className="mr-between-sm inline-flex items-center rounded-full bg-text-on-accent/20 px-inside-sm text-xs">{lnk.type}</span>
                <span className="truncate max-w-48">{lnk.label || lnk.url}</span>
              </a>
            ))}
          </div>
        </>
      )}
      <Field label="Artist">
        {control => (
          <AutocompleteInput
            id={control.id}
            name="artist"
            value={form.artist}
            onValueChange={(v) => onChange({ target: { name: 'artist', value: v } } as React.ChangeEvent<HTMLInputElement>)}
            suggestions={suggestedArtists}
            inputClassName="input-base"
            disabled={loading}
            autoComplete="off"
          />
        )}
      </Field>
      <Field label="Title">
        {control => (
          <input
            {...control}
            className="input-base"
            name="title"
            value={form.title}
            onChange={onChange}
            required
            disabled={loading}
          />
        )}
      </Field>
      {/* #211: a song typed by hand is suggested to the Catalog (checked by default). A song
          linked to the Catalog is in it already: no checkbox. `rejected` shows checked — the
          owner isn't told; unchecking then checking suggests it again. */}
      {onSetCatalogSuggestion && !form.sourceCatalogUid && (
        <div>
          <label className="inline-flex items-center gap-between-sm cursor-pointer text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent-control"
              checked={form.catalogSuggestion === 'suggested' || form.catalogSuggestion === 'rejected'}
              onChange={(e) => onSetCatalogSuggestion(e.target.checked ? 'suggested' : 'private')}
              disabled={loading}
              aria-describedby="song-catalog-suggestion-help"
            />
            Suggest this song for the Catalog
          </label>
          <p id="song-catalog-suggestion-help" className="text-xs text-text-subtle mt-between-xs">
            Shares only the artist, title, musical details (key, BPM…) and official links, never your notes or instruments. Uncheck it for your own compositions.
          </p>
        </div>
      )}
      {duplicate && (
        <DuplicateBanner>
          <p>
            <span className="font-medium">"{songLabel(duplicate)}"</span>
            {' '}already exists in your songlist.
          </p>
          {onEditDuplicate && (
            <button
              type="button"
              onClick={onEditDuplicate}
              className="btn-link mt-between-xs"
              disabled={loading}
            >
              Edit this song →
            </button>
          )}
        </DuplicateBanner>
      )}
      <div className="flex items-center gap-between-md">
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={onAutoFillMetadata}
          disabled={loading || metadataLoading || !form.title || !form.artist}
        >
          {metadataLoading ? 'Auto-filling…' : 'Auto-fill metadata'}
        </button>
        <p className="text-xs text-text-subtle">
          {metadataSource ? `Metadata found: ${metadataSource}` : 'Artist + title required'}
        </p>
      </div>
      {/* A card inside the form's card (#285), like the Songlist sidebar's filter modules. No
          overflow-hidden here: the Genres and Languages lists drop below their field and must
          not be clipped at the card's edge. */}
      <Card tone="nested" padding="none">
      <Disclosure
        className="divide-y divide-border-nested"
        title="Details"
        open={detailsAccordionOpen}
        onToggle={() => setDetailsAccordionOpen(!detailsAccordionOpen)}
        bodyClassName="space-y-between-lg p-inside-md"
      >
        <Field label="Genres">
          {control => (<>
          <div className="relative z-30">
            <input
              {...control}
              type="text"
              placeholder="Search or select a genre"
              value={genreSearchQuery}
              onChange={(e) => { setGenreSearchQuery(e.target.value); setSelectedGenreIndex(-1); }}
              onFocus={() => setGenreSearchOpen(true)}
              onBlur={() => setTimeout(() => setGenreSearchOpen(false), 200)}
              onKeyDown={(e) => handleComboKeyDown(
                e, filteredGenreOptions, selectedGenreIndex, setSelectedGenreIndex, setGenreSearchOpen,
                (genre) => { onToggleGenre(genre); setGenreSearchQuery(''); setGenreSearchOpen(false); setSelectedGenreIndex(-1); },
              )}
              className="input-base"
              disabled={loading}
              {...comboboxInputAria('song-genres-list', genreSearchOpen, selectedGenreIndex)}
            />
            {genreSearchOpen && (
                <div ref={genreListRef} id="song-genres-list" role="listbox" className={LISTBOX}>
                  {filteredGenreOptions.map((genre, index) => (
                      <button
                        key={genre}
                        type="button"
                        {...comboboxOptionAria('song-genres-list', index, selectedGenreIndex)}
                        onMouseEnter={() => setSelectedGenreIndex(index)}
                        onClick={() => {
                          onToggleGenre(genre);
                          setGenreSearchQuery('');
                          setGenreSearchOpen(false);
                          setSelectedGenreIndex(-1);
                        }}
                        className={option(index === selectedGenreIndex)}
                        disabled={loading}
                      >
                        {genre}
                      </button>
                    ))}
                  {filteredGenreOptions.length === 0 && (
                    <div className={NO_OPTION}>No genres found</div>
                  )}
                </div>
            )}
          </div>
          {currentGenres.length > 0 && (
            <div className="mt-between-sm flex flex-wrap gap-between-sm">
              {currentGenres.map(genre => (
                <RemovableChip key={genre} label={genre} onRemove={() => onToggleGenre(genre)} disabled={loading} />
              ))}
            </div>
          )}
          </>)}
        </Field>
        <Field label="Album">
          {control => (
            <AutocompleteInput
              id={control.id}
              name="album"
              value={typeof form.album === 'string' ? form.album : ''}
              onValueChange={(v) => onChange({ target: { name: 'album', value: v } } as React.ChangeEvent<HTMLInputElement>)}
              suggestions={suggestedAlbums}
              inputClassName="input-base"
              wrapperClassName="relative z-25"
              disabled={loading}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Languages">
          {control => (<>
          <div className="relative z-20">
            <input
              {...control}
              type="text"
              placeholder="Search or select a language"
              value={languageSearchQuery}
              onChange={(e) => { setLanguageSearchQuery(e.target.value); setSelectedLanguageIndex(-1); }}
              onFocus={() => setLanguageSearchOpen(true)}
              onBlur={() => setTimeout(() => setLanguageSearchOpen(false), 200)}
              onKeyDown={(e) => handleComboKeyDown(
                e, filteredLanguageOptions, selectedLanguageIndex, setSelectedLanguageIndex, setLanguageSearchOpen,
                (language) => { onToggleLanguage(language); setLanguageSearchQuery(''); setLanguageSearchOpen(false); setSelectedLanguageIndex(-1); },
              )}
              className="input-base"
              disabled={loading}
              {...comboboxInputAria('song-languages-list', languageSearchOpen, selectedLanguageIndex)}
            />
            {languageSearchOpen && (
                <div ref={languageListRef} id="song-languages-list" role="listbox" className={LISTBOX}>
                  {filteredLanguageOptions.map((language, index) => (
                      <button
                        key={language}
                        type="button"
                        {...comboboxOptionAria('song-languages-list', index, selectedLanguageIndex)}
                        onMouseEnter={() => setSelectedLanguageIndex(index)}
                        onClick={() => {
                          onToggleLanguage(language);
                          setLanguageSearchQuery('');
                          setLanguageSearchOpen(false);
                          setSelectedLanguageIndex(-1);
                        }}
                        className={option(index === selectedLanguageIndex)}
                        disabled={loading}
                      >
                        {language}
                      </button>
                    ))}
                  {filteredLanguageOptions.length === 0 && (
                    <div className={NO_OPTION}>No languages found</div>
                  )}
                </div>
            )}
          </div>
          {currentLanguages.length > 0 && (
            <div className="mt-between-sm flex flex-wrap gap-between-sm">
              {currentLanguages.map(language => (
                <RemovableChip key={language} label={language} onRemove={() => onToggleLanguage(language)} disabled={loading} />
              ))}
            </div>
          )}
          </>)}
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-between-lg">
          {/* An invalid duration is painted by input-base from aria-invalid, which <Field> sets with its error. */}
          <Field label="Duration (m:ss)" error={durationError}>
            {control => (
            <input
              {...control}
              ref={durationInputRef}
              className="input-base"
              name="durationSeconds"
              type="text"
              inputMode="numeric"
              value={durationText}
              onChange={(e) => {
                setDurationText(e.target.value);
                if (durationError) setDurationError(null);
              }}
              onBlur={() => {
                const trimmed = durationText.trim();
                if (trimmed === '') {
                  // Cleared on purpose — no error, commit "no duration".
                  setDurationError(null);
                  setDurationText('');
                  lastCommittedSeconds.current = null;
                  onSetDurationSeconds?.(null);
                  return;
                }
                const seconds = parseDurationToSeconds(durationText);
                if (seconds === null) {
                  // Keep what the user typed and tell them what's wrong.
                  setDurationError('Use m:ss (e.g. 3:30) or whole minutes; seconds must be 0–59.');
                  return;
                }
                setDurationError(null);
                setDurationText(formatSecondsToMmss(seconds)); // canonicalise (3:3 → 3:30)
                lastCommittedSeconds.current = seconds;
                onSetDurationSeconds?.(seconds);
              }}
              disabled={loading}
            />
            )}
          </Field>
          <Field label="BPM">
            {control => (
              <input
                {...control}
                className="input-base"
                name="bpm"
                type="number"
                value={form.bpm ?? ''}
                onChange={onChange}
                min={0}
                disabled={loading}
              />
            )}
          </Field>
          <Field label="Time Signature">
            {control => (
              <select
                {...control}
                className="input-base"
                name="timeSignature"
                value={form.timeSignature || ''}
                onChange={onChange}
                disabled={loading}
              >
                <option value="">Select a time signature</option>
                {timeSignatureOptions.map(ts => (
                  <option key={ts} value={ts}>{ts}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-between-lg">
          <Field label="Key">
            {control => (
              <select
                {...control}
                className="input-base"
                name="key"
                value={form.key || ''}
                onChange={onChange}
                disabled={loading}
              >
                <option value="">Select a key</option>
                {keyOptions.map(k => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Mode">
            {control => (
              <select
                {...control}
                className="input-base"
                name="mode"
                value={form.mode || ''}
                onChange={onChange}
                disabled={loading}
              >
                <option value="">Select a mode</option>
                {modeOptions.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Pitch Standard (Hz)">
            {control => (
              <input
                {...control}
                className="input-base"
                name="pitchStandard"
                type="number"
                value={form.pitchStandard ?? 440}
                onChange={onChange}
                min={400}
                max={500}
                disabled={loading}
              />
            )}
          </Field>
        </div>
      </Disclosure>
      </Card>
      <StreamingLinksEditor
        links={form.streamingLinks || []}
        onChange={(links) => onSetStreamingLinks?.(links)}
        disabled={loading}
      />
      <div>
        <span className={GROUP_CAPTION}>Instruments</span>
        <SongFormInstruments
          currentInstruments={currentInstruments}
          capo={form.capo ?? null}
          instrumentDifficulty={form.instrumentDifficulty || {}}
          instrumentTuning={form.instrumentTuning || {}}
          currentTechniques={currentTechniques}
          instrumentLinks={form.instrumentLinks || null}
          myInstrumentUid={form.myInstrumentUid}
          onChangeInstruments={onChangeInstruments}
          onSetInstrumentDifficulty={onSetInstrumentDifficulty}
          onSetCapo={(capo) => {
            onChange({
              target: {
                name: 'capo',
                value: capo === null ? '' : String(capo),
              },
            } as React.ChangeEvent<HTMLInputElement>);
          }}
          onSetInstrumentTuning={onSetInstrumentTuning}
          onToggleTechnique={onToggleTechnique}
          onSetInstrumentLinksForInstrument={onSetInstrumentLinksForInstrument}
          onSetMyInstrumentUid={onSetMyInstrumentUid}
          onMarkAsPlayedNow={onMarkAsPlayedNow}
          myInstruments={myInstruments}
          songPlays={songPlays}
          playsUnknown={playsUnknown}
          formatLastPlayed={formatLastPlayed}
          mode={mode}
          loading={loading}
          expandedInstruments={expandedInstruments}
          setExpandedInstruments={setExpandedInstruments}
        />
        
        <Field label="Add an instrument" className="mt-between-lg">
          {control => (
          <select
            {...control}
            value={selectedInstrumentType}
            onChange={(e) => {
              const value = e.target.value;
              if (value && !currentInstruments.includes(value)) {
                onChangeInstruments([...currentInstruments, value]);
                setExpandedInstruments(new Set([...expandedInstruments, value]));
              }
              setSelectedInstrumentType('');
            }}
            className="input-base"
            disabled={loading}
          >
            <option value="">Select an instrument to add</option>
            {instrumentTypeOptions.filter(inst => !currentInstruments.includes(inst)).map(inst => (
              <option key={inst} value={inst}>{inst}</option>
            ))}
          </select>
          )}
        </Field>
      </div>

      {playlistSlot}

      <Field label="Notes">
        {control => (
          <textarea
            {...control}
            className="input-base"
            name="notes"
            value={form.notes}
            onChange={onChange}
            rows={2}
            disabled={loading}
          />
        )}
      </Field>
      <div className="flex items-center justify-between gap-between-sm">
        <div>
          {mode === 'edit' && onDelete && (
            <button
              type="button"
              className="btn-danger"
              onClick={onDelete}
              disabled={loading}
            >
              Delete
            </button>
          )}
        </div>
        {/* Story 13.1 + 17.2: both add and edit auto-save — no Save/Cancel/Add
            button here; the "← Songlist" link above the title handles leaving (#285). In
            add mode the song is created at the debounce, then the panel switches
            to edit mode invisibly. */}
      </div>
    </form>
  );
}

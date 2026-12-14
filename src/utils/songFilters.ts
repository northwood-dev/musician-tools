import type { Playlist } from '../services/playlistService';
import type { Song } from '../services/songService';
import type { ArtistAlias } from '../services/artistAliasService';
import { songSearchMatcher } from './songSearch';
import { instrumentsOf } from './songInstruments';
import { listOf } from './listOf';
import { instrumentStandardTunings, instrumentTuningsMap, standardTuningLabel } from '../constants/instrumentTypes';

// Special `instrumentFilter` value: match only songs linked to no instrument (orphans).
export const NO_INSTRUMENT = '__none__';

// Special `tuningFilter` value: standard tuning, i.e. no tuning stored for the filtered
// instrument (#306: "no tuning set" IS standard tuning).
export const STANDARD_TUNING = '__standard__';

/** The Songlist's "Filter by tuning" choices for an instrument: its standard first, named as in
 * the song form, then its other tunings. None for an instrument with no tunings (#306). */
export function tuningFilterOptions(instrument: string): { value: string; label: string }[] {
  const tunings = instrumentTuningsMap[instrument];
  if (!tunings) return [];
  const standard = instrumentStandardTunings[instrument] ? [{ value: STANDARD_TUNING, label: standardTuningLabel(instrument) }] : [];
  return [...standard, ...tunings];
}

/** An instrument filter naming a real instrument: not empty, not the No instrument value (#98). */
export const isRealInstrument = (instrumentFilter: string): boolean =>
  instrumentFilter !== '' && instrumentFilter !== NO_INSTRUMENT;

export type SongFilterOptions = {
  searchQuery: string;
  /** Typing an alias in full also searches for its artist (#76). */
  artistAliases?: Pick<ArtistAlias, 'alias' | 'artist'>[];
  instrumentFilter: string;
  instrumentMatchMode: 'all' | 'any';
  myInstrumentFilter: string;
  tuningFilter: string;
  instrumentDifficultyFilter: number | '';
  capoFilter: number | '';
  techniqueFilters: Set<string>;
  techniqueMatchMode: 'all' | 'any';
  genreFilters: Set<string>;
  genreMatchMode: 'all' | 'any';
  keyFilter: string;
  bpmMinFilter: string;
  bpmMaxFilter: string;
  pitchStandardMinFilter: string;
  pitchStandardMaxFilter: string;
  timeSignatureFilter: string;
  modeFilter: string;
  languageFilters: Set<string>;
  languageMatchMode: 'all' | 'any';
  playlistFilter: string;
  playlists: Playlist[];
  instrumentMatchModeAll?: boolean;
};

// Subset of filter state that counts as an "active filter": what describeActiveFilters
// turns into chips (#188). Search query and match modes are NOT filters.
export type ActiveFilterState = {
  instrumentFilter: string;
  myInstrumentFilter: string;
  instrumentDifficultyFilter: number | '';
  capoFilter: number | '';
  tuningFilter: string;
  keyFilter: string;
  bpmMinFilter: string;
  bpmMaxFilter: string;
  pitchStandardMinFilter: string;
  pitchStandardMaxFilter: string;
  timeSignatureFilter: string;
  modeFilter: string;
  languageFilters: Set<string>;
  playlistFilter: string;
  techniqueFilters: Set<string>;
  genreFilters: Set<string>;
};

/** What removing one chip clears (#188). Multi-value filters name the value to drop. */
export type ActiveFilterRemoval =
  | { filter: 'instrument' | 'myInstrument' | 'playlist' | 'difficulty' | 'capo' | 'tuning' | 'key' | 'mode' | 'timeSignature' | 'bpm' | 'pitch' }
  | { filter: 'technique' | 'genre' | 'language'; value: string };

// `pastel`: the value its colour is drawn from (#284) — the raw value, not the label, so the
// same key or mode has the same pastel here ("Key: A") as on the Catalog ("A").
export type ActiveFilterChip = { key: string; label: string; pastel: string; remove: ActiveFilterRemoval };

/** Names the filter state can't know by itself (it only holds uids and tuning values). */
export type ActiveFilterNames = {
  playlists: { uid: string; name: string }[];
  myInstruments: { uid: string; type?: string | null; name: string }[];
  tunings: { value: string; label: string }[];
};

function rangeLabel(min: string, max: string, unit: string): string | null {
  if (min && max) return `${min}–${max} ${unit}`;
  if (min) return `≥ ${min} ${unit}`;
  if (max) return `≤ ${max} ${unit}`;
  return null;
}

// The "Other" option several sidebar lists end with: alone on a chip it says nothing.
const OTHER = 'Other';

// #188: one chip per active filter VALUE, in the sidebar's section order. A prefix is
// added only where the bare value would be ambiguous ("Key: C", and every list's
// "Other": "Instrument: Other", "Technique: Other", "Tuning: Other"…).
// Search text and the All/Any match modes are never chips.
export function describeActiveFilters(f: ActiveFilterState, names: ActiveFilterNames): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  const single = (filter: Exclude<ActiveFilterRemoval['filter'], 'technique' | 'genre' | 'language'>, label: string, pastel = label) =>
    chips.push({ key: filter, label, pastel, remove: { filter } });
  const each = (filter: 'technique' | 'genre' | 'language', values: Set<string>, label: (value: string) => string = v => v) =>
    values.forEach(value => chips.push({ key: `${filter}:${value}`, label: label(value), pastel: value, remove: { filter, value } }));

  if (f.instrumentFilter) {
    single('instrument', f.instrumentFilter === NO_INSTRUMENT ? 'No instrument' : f.instrumentFilter === OTHER ? 'Instrument: Other' : f.instrumentFilter, f.instrumentFilter);
  }
  if (f.myInstrumentFilter) {
    const mine = names.myInstruments.find(i => i.uid === f.myInstrumentFilter);
    single('myInstrument', mine ? `My instrument: ${mine.type ? `${mine.type} - ${mine.name}` : mine.name}` : 'My instrument');
  }
  if (f.playlistFilter) {
    const playlist = names.playlists.find(p => p.uid === f.playlistFilter);
    single('playlist', playlist ? `Playlist: ${playlist.name}` : 'Playlist');
  }
  if (f.instrumentDifficultyFilter) single('difficulty', `Up to ${f.instrumentDifficultyFilter} ★`);
  if (f.capoFilter !== '') single('capo', `Capo ${f.capoFilter}`);
  if (f.tuningFilter) {
    const label = f.tuningFilter === OTHER ? 'Tuning: Other' : names.tunings.find(t => t.value === f.tuningFilter)?.label ?? f.tuningFilter;
    single('tuning', label, f.tuningFilter);
  }
  each('technique', f.techniqueFilters, v => (v === OTHER ? 'Technique: Other' : v));
  each('genre', f.genreFilters);
  each('language', f.languageFilters);
  if (f.keyFilter) single('key', `Key: ${f.keyFilter}`, f.keyFilter);
  if (f.modeFilter) single('mode', `Mode: ${f.modeFilter}`, f.modeFilter);
  if (f.timeSignatureFilter) single('timeSignature', f.timeSignatureFilter === OTHER ? 'Time signature: Other' : f.timeSignatureFilter, f.timeSignatureFilter);
  const bpm = rangeLabel(f.bpmMinFilter, f.bpmMaxFilter, 'BPM');
  if (bpm) single('bpm', bpm);
  const pitch = rangeLabel(f.pitchStandardMinFilter, f.pitchStandardMaxFilter, 'Hz');
  if (pitch) single('pitch', pitch);
  return chips;
}

export function applySongFilters(songs: Song[], opts: SongFilterOptions): Song[] {
  const {
    searchQuery,
    artistAliases = [],
    instrumentFilter,
    instrumentMatchMode,
    myInstrumentFilter,
    tuningFilter,
    instrumentDifficultyFilter,
    capoFilter,
    techniqueFilters,
    techniqueMatchMode,
    genreFilters,
    genreMatchMode,
    keyFilter,
    bpmMinFilter,
    bpmMaxFilter,
    pitchStandardMinFilter,
    pitchStandardMaxFilter,
    timeSignatureFilter,
    modeFilter,
    languageFilters,
    languageMatchMode,
    playlistFilter,
    playlists,
  } = opts;

  const matchesSearch = songSearchMatcher(searchQuery, artistAliases);

  return songs.filter(song => {
    const passesSearch = matchesSearch(song);

    const isNoInstrument = instrumentFilter === NO_INSTRUMENT;
    const selected = instrumentFilter && !isNoInstrument ? [instrumentFilter] : [];
    const songInstruments = instrumentsOf(song);
    const passesInstrument = isNoInstrument
      ? songInstruments.length === 0
      : (selected.length === 0 ||
        (instrumentMatchMode === 'all'
          ? selected.every(inst => songInstruments.includes(inst))
          : selected.some(inst => songInstruments.includes(inst))));

    const passesMyInstrument = !myInstrumentFilter || song.myInstrumentUid === myInstrumentFilter;

    // Tuning/difficulty are per-instrument: not applicable when filtering for instrument-less songs.
    const songTuning = instrumentFilter ? song.instrumentTuning?.[instrumentFilter] : undefined;
    const passesTuning = isNoInstrument || !tuningFilter || (!!instrumentFilter && (
      tuningFilter === STANDARD_TUNING ? !songTuning : songTuning === tuningFilter
    ));

    const rawSongDifficulty: unknown =
      instrumentFilter && song.instrumentDifficulty
        ? (song.instrumentDifficulty as Record<string, unknown>)[instrumentFilter]
        : undefined;
    const songDifficulty = (() => {
      if (rawSongDifficulty === undefined || rawSongDifficulty === null) return undefined;
      if (typeof rawSongDifficulty === 'number') return rawSongDifficulty;
      if (typeof rawSongDifficulty === 'string') {
        const trimmed = rawSongDifficulty.trim();
        if (!trimmed) return undefined;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : undefined;
      }
      const parsed = Number(rawSongDifficulty);
      return Number.isFinite(parsed) ? parsed : undefined;
    })();
    const passesDifficulty = isNoInstrument || !instrumentDifficultyFilter || (
      instrumentFilter
        ? (typeof songDifficulty === 'number' && Number.isFinite(songDifficulty) && songDifficulty <= instrumentDifficultyFilter)
        : false
    );

    const rawSongCapo: unknown = song.capo;
    const songCapo = (() => {
      if (rawSongCapo === undefined || rawSongCapo === null) return undefined;
      if (typeof rawSongCapo === 'number') {
        return Number.isInteger(rawSongCapo) && rawSongCapo >= 1 && rawSongCapo <= 12 ? rawSongCapo : undefined;
      }
      if (typeof rawSongCapo === 'string') {
        const trimmed = rawSongCapo.trim();
        if (!trimmed) return undefined;
        const parsed = Number(trimmed);
        return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : undefined;
      }
      const parsed = Number(rawSongCapo);
      return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : undefined;
    })();
    const passesCapo = capoFilter === '' || (typeof songCapo === 'number' && Number.isFinite(songCapo) && songCapo === capoFilter);

    const selectedTech = Array.from(techniqueFilters);
    const songTechniques = Array.isArray(song.technique)
      ? song.technique
      : (song.technique ? [song.technique] : []);
    const passesTechnique =
      selectedTech.length === 0 ||
      (techniqueMatchMode === 'all'
        ? selectedTech.every(t => songTechniques.includes(t))
        : selectedTech.some(t => songTechniques.includes(t)));

    const selectedGenres = Array.from(genreFilters);
    const songGenres = listOf(song.genre);
    const passesGenre =
      selectedGenres.length === 0 ||
      (genreMatchMode === 'all'
        ? selectedGenres.every(g => songGenres.includes(g))
        : selectedGenres.some(g => songGenres.includes(g)));

    const passesKey = !keyFilter || song.key === keyFilter;

    const min = bpmMinFilter ? parseInt(bpmMinFilter, 10) : undefined;
    const max = bpmMaxFilter ? parseInt(bpmMaxFilter, 10) : undefined;
    const bpm = song.bpm;
    const passesBpm = (
      (min === undefined || (typeof bpm === 'number' && bpm >= min)) &&
      (max === undefined || (typeof bpm === 'number' && bpm <= max))
    );

    const pitchMin = pitchStandardMinFilter ? parseInt(pitchStandardMinFilter, 10) : undefined;
    const pitchMax = pitchStandardMaxFilter ? parseInt(pitchStandardMaxFilter, 10) : undefined;
    const pitch = song.pitchStandard;
    const passesPitch = (
      (pitchMin === undefined || (typeof pitch === 'number' && pitch >= pitchMin)) &&
      (pitchMax === undefined || (typeof pitch === 'number' && pitch <= pitchMax))
    );

    const passesTimeSignature = !timeSignatureFilter || song.timeSignature === timeSignatureFilter;
    const passesMode = !modeFilter || song.mode === modeFilter;
    
    const selectedLanguages = Array.from(languageFilters);
    const songLanguages = listOf(song.language);
    const passesLanguage =
      selectedLanguages.length === 0 ||
      (languageMatchMode === 'all'
        ? selectedLanguages.every(l => songLanguages.includes(l))
        : selectedLanguages.some(l => songLanguages.includes(l)));

    const passesPlaylist = !playlistFilter || (playlists.find(p => p.uid === playlistFilter)?.songUids || []).includes(song.uid);

    return passesSearch && passesInstrument && passesMyInstrument && passesTechnique && passesGenre && passesTuning && passesDifficulty && passesCapo && passesKey && passesBpm && passesPitch && passesTimeSignature && passesMode && passesLanguage && passesPlaylist;
  });
}
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BulkSetInstrument, type InstrumentAdded } from '../components/BulkSetInstrument';
import { BulkAddToPlaylist } from '../components/BulkAddToPlaylist';
import { BulkActionBar } from '../components/BulkActionBar';
import { MarkSelectedPlayedButton } from '../components/MarkSelectedPlayedButton';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from '../components/PlaylistsLoadMessage';
import { usePlaylistMembership, withMember } from '../hooks/usePlaylistMembership';
import { useArtistAliases } from '../hooks/useArtistAliases';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom';
import { SectionTitle } from '../components/Section';
import { SongForm } from '../components/SongForm';
import SongsList from '../components/SongsList';
import { songService, SongConflictError, type CreateSongDTO, type UpdateSongDTO, type Song, SongsGoneError } from '../services/songService';
import type { StreamingLink } from '../utils/streamingLinks';
import { instrumentService, type Instrument } from '../services/instrumentService';
import { songPlayService, type SongPlay } from '../services/songPlayService';
import { playlistService, PlaylistConflictError, type Playlist } from '../services/playlistService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { instrumentTechniquesMap, instrumentTypeOptions } from '../constants/instrumentTypes';
import { sectionOfFilter, type FilterSectionId } from '../utils/filterSections';
import { useFilterSectionsLayout } from '../hooks/useFilterSectionsLayout';
import { useKeyboardShortcut } from '../hooks/useKeyboardShortcut';
import { applySongFilters, describeActiveFilters, isRealInstrument, tuningFilterOptionsFor, type ActiveFilterChip } from '../utils/songFilters';
import { Combobox, type ComboboxOption } from '../components/Combobox';
import { matchesTyped } from '../utils/comboboxOptions';
import { useAutosave } from '../hooks/useAutosave';
import { useRowSelection } from '../hooks/useRowSelection';
import { useToast } from '../contexts/ToastContext';
import { MarkAsPlayedButton } from '../components/MarkAsPlayedButton';
import EmptySonglistCollections from '../components/EmptySonglistCollections';
import CatalogSourceBanner from '../components/CatalogSourceBanner';
import { findDuplicateSong, songIdentityKey } from '../utils/songDuplicate';
import { formatLocalDate } from '../utils/heatmap';
import { instrumentsOf } from '../utils/songInstruments';
import { listOf } from '../utils/listOf';
import { Notice } from '../components/Notice';
import { LiveNotice } from '../components/LiveNotice';
import { Page, PageTitle } from '../components/Page';
import { Card } from '../components/Card';
import { cn } from '../utils/cn';
import { RemovableChip } from '../components/Chip';
import { withSongIfAbsent } from '../hooks/useSonglistMatcher';
import { songLabel } from '../utils/songLabel';
import { SongInline } from '../components/SongName';
import { Chevron } from '../components/Chevron';
import { lastPlayedFor } from '../utils/lastPlayed';
import { plural } from '../utils/plural';

// The value of the playlist picker's Create row (never a playlist uid).

const initialSong: CreateSongDTO = {
  title: '',
  bpm: null,
  durationSeconds: null,
  key: '',
  capo: null,
  notes: '',
  instrument: [],
  instrumentDifficulty: {},
  instrumentTuning: {},
  artist: '',
  album: '',
  language: [],
  genre: [],
  technique: [],
  pitchStandard: 440,
  timeSignature: '',
  mode: '',
  lastPlayed: undefined,
  catalogSuggestion: 'suggested', // #211: a song typed by hand is suggested by default
};

/** A copy of the set without that value (#188: one chip removes one value). */
const withoutValue = (values: Set<string>, value: string) => {
  const next = new Set(values);
  next.delete(value);
  return next;
};

// #242 / #244: what one round of plays requests learned — each asked song's plays, and the
// songs whose request failed (their plays are unknown).
type PlaysRound = { plays: Map<string, SongPlay[]>; failed: Set<string> };

// A saved set of names (genres, techniques, languages), without the empty value the sidebar's old
// "Clear filters" put there (#290): it showed as a blank chip.
function readSavedNames(key: string): Set<string> {
  const saved = typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  const names: unknown = saved ? JSON.parse(saved) : [];
  return new Set(Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string' && n !== '') : []);
}

// #352: what a "Mark as played" on the selection that stopped half way says. The songs
// already marked leave the selection; the others stay, ready for a retry.
function markFailedMessage(marked: number, total: number, instrument: string): string {
  if (marked === total) {
    // Every play was recorded; only the refresh of the last plays failed.
    return `Couldn't refresh when the ${plural(total, 'song was', 'songs were')} last played. Reload the songlist.`;
  }
  const left = total - marked;
  const what = marked === 0 ? plural(total, 'the song', `${total} songs`) : `${left} of ${total} songs`;
  return `Couldn't mark ${what} as played on ${instrument}. ${plural(left, 'It is', 'They are')} still selected.`;
}

function Songs() {
  const normalizeCapoValue = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) return null;
    return parsed;
  };

  const [songs, setSongs] = useState<Song[]>([]);
  const [songsLoaded, setSongsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [form, setForm] = useState<CreateSongDTO>(initialSong);
  // Story 18.2: editingUid + the list/form mode are DERIVED from the URL (see the
  // useParams block below), not useState — /songs (list), /songs/new (add),
  // /songs/:uid (edit). Refresh keeps the open song; the browser Back button is
  // handled by useBlocker.
  // Story 13.1: serialization of the form as last loaded/saved, used to skip
  // redundant auto-saves (compared form-to-form, so it's stable). null = not editing.
  const [editBaselineJson, setEditBaselineJson] = useState<string | null>(null);
  // #192: in add mode, the form as opened when it was prefilled (null = blank add form).
  // Auto-create waits until the form differs from it.
  const [addBaselineJson, setAddBaselineJson] = useState<string | null>(null);
  // Story 13.1: ambient auto-save status shown next to the title while editing.
  // Story 17.2: 'conflict' = a duplicate (title+artist) blocked the write (client
  // guard or a server 409) — distinct from 'error' (a retryable network/500 failure).
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error' | 'conflict'>('idle');
  // Local clock time (HH:MM) of the last successful save — reassurance that it landed.
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  // Removed unused sortByLastPlayed
  const [sortColumn, setSortColumn] = useState<string | null>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsSortColumn') : null;
    return saved ? saved : null;
  });
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsSortDirection') : null;
    return saved === 'desc' ? 'desc' : 'asc';
  });
  const [genreFilters, setGenreFilters] = useState<Set<string>>(() => {
    return readSavedNames('songsGenreFilters');
  });
  const [genreMatchMode, setGenreMatchMode] = useState<'any' | 'all'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsGenreMatchMode') : null;
    return saved === 'any' ? 'any' : 'all';
  });
  // Story 18.2: deep-link to /songs/:uid with an unknown/foreign uid → getSong 404
  // (scoped, story 7.5) → "Song not found" screen.
  const [notFound, setNotFound] = useState(false);
  // True only once the edit form actually represents its /songs/:uid target (record
  // built or fetch resolved) — NOT while a deep-link is still loading and NOT on a 404.
  // Gates the empty-title guards so an unbuilt/not-found form is never mistaken for a
  // fresh titleless draft and silently deleted (code-review 18.2, HIGH).
  const [formReady, setFormReady] = useState(false);
  // True when the edit form was opened by following the "already exists" link
  // from the add form — drives the "reset your filters" hint, since a song
  // reached that way is typically hidden from the list by a filter.
  const [cameFromDuplicate, setCameFromDuplicate] = useState(false);
  const [loading, setLoading] = useState(false);
  // Persistent row selection (survives refresh via localStorage) — shared hook (19.9).
  const songSelection = useRowSelection({ persistKey: 'songsSelectedUids' });
  const selectedSongs = songSelection.selected; // the live Set — .size / .has / Array.from stay as-is
  // The selection bar's Set instrument panel and Add to playlist window (#71: one open at a
  // time). The playlists ticked in Add to playlist live in its window, gone whenever it closes
  // (#364).
  const [bulkPlaylistOpen, setBulkPlaylistOpen] = useState(false);
  const [bulkInstrumentOpen, setBulkInstrumentOpen] = useState(false);
  const closeBulkPlaylistWindow = () => setBulkPlaylistOpen(false);
  const setBulkPlaylistWindow = (open: boolean) => {
    if (open) setBulkInstrumentOpen(false);
    setBulkPlaylistOpen(open);
  };
  const setBulkInstrumentPanel = (open: boolean) => {
    if (open) closeBulkPlaylistWindow();
    setBulkInstrumentOpen(open);
  };
  // The selection is restored from the browser, so it can name songs that no longer exist
  // (deleted elsewhere, another account). They would keep it from ever being empty (#33).
  // Only after a successful load: before that, every restored song looks missing.
  useEffect(() => {
    if (!songsLoaded) return;
    const liveUids = new Set(songs.map(song => song.uid));
    const missingUids = Array.from(selectedSongs).filter(uid => !liveUids.has(uid));
    if (missingUids.length > 0) songSelection.removeMany(missingUids);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- songSelection is a new object each render
  }, [songsLoaded, songs, selectedSongs]);
  // One rule for every way of emptying the selection (#33): checkmarks left in the window
  // must never apply to a later, unrelated selection.
  useEffect(() => {
    if (selectedSongs.size === 0) closeBulkPlaylistWindow();
  }, [selectedSongs.size]);
  // #352: the app's one toast system — a success goes away by itself, an error stays.
  const toast = useToast();
  // #250: after Mark as played, the songs that had no duration — their session entry has no
  // minutes. 'song' on the song page (Add a duration opens the field), 'list' after marking
  // several selected songs (each one named and linked).
  const [noDurationNotice, setNoDurationNotice] = useState<
    { kind: 'song' } | { kind: 'list'; songs: Pick<Song, 'uid' | 'artist' | 'title'>[] } | null
  >(null);
  const [revealDurationRequest, setRevealDurationRequest] = useState(0);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // Story 17.2: popup shown when leaving a song whose title was emptied AND it has
  // value (other fields / practice / playlist). A "fresh" titleless draft is deleted
  // silently instead (Seuil 1).
  const [emptyTitleDialogOpen, setEmptyTitleDialogOpen] = useState(false);
  const [deleteMode, setDeleteMode] = useState<'single' | 'multiple' | null>(null);
  const [deleteUid, setDeleteUid] = useState<string | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataSource, setMetadataSource] = useState<string | null>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsSidebarExpanded') : null;
    return saved === 'false' ? false : true; // default to expanded unless persisted false
  });
  // Mobile-only "Filters" disclosure (< lg). Ephemeral by design — never persisted (D7).
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [instrumentFilter, setInstrumentFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsInstrumentFilter') : null;
    return saved ? saved : '';
  });
  const [instrumentDifficultyFilter, setInstrumentDifficultyFilter] = useState<number | ''>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsInstrumentDifficultyFilter') : null;
    return saved ? Number(saved) : '';
  });
  const [capoFilter, setCapoFilter] = useState<number | ''>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsCapoFilter') : null;
    const normalized = saved !== null ? normalizeCapoValue(saved) : null;
    return normalized === null ? '' : normalized;
  });
  const [myInstrumentFilter, setMyInstrumentFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsMyInstrumentFilter') : null;
    return saved ? saved : '';
  });
  const [myInstruments, setMyInstruments] = useState<Instrument[]>([]);
  const [instrumentMatchMode, setInstrumentMatchMode] = useState<'any' | 'all'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsInstrumentMatchMode') : null;
    return saved === 'any' ? 'any' : 'all'; // default to 'all' for exclusive filtering
  });
  const [techniqueFilters, setTechniqueFilters] = useState<Set<string>>(() => {
    return readSavedNames('songsTechniqueFilters');
  });
  const [techniqueMatchMode, setTechniqueMatchMode] = useState<'any' | 'all'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsTechniqueMatchMode') : null;
    return saved === 'any' ? 'any' : 'all';
  });
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsSearchQuery') : null;
    return saved || '';
  });
  const [tuningFilter, setTuningFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsTuningFilter') : null;
    return saved || '';
  });
  const [keyFilter, setKeyFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsKeyFilter') : null;
    return saved || '';
  });
  const [bpmMinFilter, setBpmMinFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsBpmMinFilter') : null;
    return saved || '';
  });
  const [bpmMaxFilter, setBpmMaxFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsBpmMaxFilter') : null;
    return saved || '';
  });
  const [pitchStandardMinFilter, setPitchStandardMinFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsPitchStandardMinFilter') : null;
    return saved || '';
  });
  const [pitchStandardMaxFilter, setPitchStandardMaxFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsPitchStandardMaxFilter') : null;
    return saved || '';
  });
  const [filtersAccordionOpen, setFiltersAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsFiltersAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [tuningAccordionOpen, setTuningAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsTuningAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [difficultyAccordionOpen, setDifficultyAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsDifficultyAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [capoAccordionOpen, setCapoAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsCapoAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [keyAccordionOpen, setKeyAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsKeyAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [techniqueAccordionOpen, setTechniqueAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsTechniqueAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [songPlays, setSongPlays] = useState<Map<string, SongPlay[]>>(new Map());
  // #242: the songs whose plays didn't load — unknown, not "never played" (shown "?").
  const [unknownPlays, setUnknownPlays] = useState<Set<string>>(new Set());
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistsLoadStatus, setPlaylistsLoadStatus] = useState<PlaylistsLoadStatus>('loading');
  // The one way the page loads its playlists: on mount, back on the list, after a bulk add, and
  // behind the picker's Retry (#56). Only the newest request's answer counts.
  const playlistsRequestRef = useRef(0);
  // Playlists the server returned to this page (create, add, remove) since the newest load
  // started: newer than that load's answer, so they win over it.
  const upsertedSinceLoadRef = useRef(new Map<string, Playlist>());
  const loadPlaylists = async () => {
    const request = ++playlistsRequestRef.current;
    upsertedSinceLoadRef.current = new Map();
    // A reload never takes back a list already loaded: the page keeps it up to date with every
    // answer, so loading and failed only describe a page that has no list yet.
    setPlaylistsLoadStatus(status => (status === 'loaded' ? status : 'loading'));
    try {
      const list = await playlistService.getAllPlaylists();
      if (request !== playlistsRequestRef.current) return;
      const newer = upsertedSinceLoadRef.current;
      setPlaylists([
        ...[...newer.values()].filter(p => !list.some(l => l.uid === p.uid)),
        ...list.map(l => newer.get(l.uid) ?? l),
      ]);
      setPlaylistsLoadStatus('loaded');
    } catch (err) {
      if (request !== playlistsRequestRef.current) return;
      console.error('Error loading playlists:', err);
      setPlaylistsLoadStatus(status => (status === 'loaded' ? status : 'failed'));
    }
  };
  const [playlistFilter, setPlaylistFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsPlaylistFilter') : null;
    return saved ? saved : '';
  });
  // The filter is restored from the browser, so it can name a playlist that no longer exists
  // (deleted, another account): the field would read "All playlists" over an empty list (#370).
  // Only once the playlists are loaded, as for the selection (#33).
  useEffect(() => {
    if (playlistsLoadStatus !== 'loaded' || !playlistFilter) return;
    if (!playlists.some(p => p.uid === playlistFilter)) setPlaylistFilter('');
  }, [playlistsLoadStatus, playlists, playlistFilter]);
  const [playlistAccordionOpen, setPlaylistAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsPlaylistAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [genreAccordionOpen, setGenreAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsGenreAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [bpmAccordionOpen, setBpmAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsBpmAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [pitchAccordionOpen, setPitchAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsPitchAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [timeSignatureAccordionOpen, setTimeSignatureAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsTimeSignatureAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [modeAccordionOpen, setModeAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsModeAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  const [timeSignatureFilter, setTimeSignatureFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsTimeSignatureFilter') : null;
    return saved || '';
  });
  const [modeFilter, setModeFilter] = useState<string>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsModeFilter') : null;
    return saved || '';
  });
  const [languageFilters, setLanguageFilters] = useState<Set<string>>(() => {
    return readSavedNames('songsLanguageFilters');
  });
  const [languageMatchMode, setLanguageMatchMode] = useState<'any' | 'all'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsLanguageMatchMode') : null;
    return saved === 'any' ? 'any' : 'all';
  });
  const [languageAccordionOpen, setLanguageAccordionOpen] = useState<boolean>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('songsLanguageAccordionOpen') : null;
    return saved === 'false' ? false : true;
  });
  // States for editing song plays and playlists
  const [editingSongPlays, setEditingSongPlays] = useState<SongPlay[]>([]);
  const [selectedPlaylistUids, setSelectedPlaylistUids] = useState<Set<string>>(new Set());
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState('');
  // Tracks which editingUid we've already seeded the playlist selection for, so a
  // later `playlists` change (e.g. creating a playlist on the fly) does NOT reset
  // the user's unsaved toggles. See the editing-data effect.
  const seededPlaylistsForEditRef = useRef<string | null>(null);
  const clearedPlaylistsForEditRef = useRef<string | null>(null);
  // Trim the query so a trailing space can't desync this from the create-detection.
  const filteredPlaylists = playlists.filter(
    p => !selectedPlaylistUids.has(p.uid) && matchesTyped(p.name, playlistSearchQuery.trim()),
  );
  // Story 10.2: offer "Create playlist" when the typed name matches NO existing
  // playlist (case-insensitive, same folding as the server's lower(name) index).
  // Compare against ALL playlists, not filteredPlaylists (which hides selected ones).
  const rawCreatePlaylistText = playlistSearchQuery.trim();
  const hasExactPlaylist = playlists.some(
    p => p.name.trim().toLowerCase() === rawCreatePlaylistText.toLowerCase(),
  );
  const showCreatePlaylist = rawCreatePlaylistText !== '' && !hasExactPlaylist;
  // The picker's rows (#313): the matching playlists, then the Create row last when shown.
  const playlistPickerOptions: ComboboxOption[] = [
    ...filteredPlaylists.map(p => ({ value: p.uid, label: p.name })),
    ...(showCreatePlaylist ? [{ value: rawCreatePlaylistText, label: `Create playlist "${rawCreatePlaylistText}"`, create: true }] : []),
  ];
  const [suggestedAlbums, setSuggestedAlbums] = useState<string[]>([]);
  const [suggestedArtists, setSuggestedArtists] = useState<string[]>([]);
  const [languageFilterOptions, setLanguageFilterOptions] = useState<string[]>([]);
  const [availableGenres, setAvailableGenres] = useState<string[]>([]);
  // Removed unused user, logout from useAuth
  
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams();

  // Story 18.2 — mode derived from the URL. /songs → list ; /songs/new → add
  // (editingUid null) ; /songs/:uid → edit. (react-router prefers the static
  // 'songs/new' route over 'songs/:uid', so params.uid is never 'new'.)
  const isNewSongRoute = location.pathname === '/songs/new';
  const editingUid = params.uid ?? null;
  // The song page's message belongs to that song: another song opens without it. The list's
  // message stays, so each named song can be fixed in turn.
  useEffect(() => {
    setNoDurationNotice(prev => (prev?.kind === 'song' ? null : prev));
  }, [editingUid]);
  // The song open right now, for an async answer to tell it hasn't moved on to another one.
  const editingUidRef = useRef(editingUid);
  editingUidRef.current = editingUid;
  const page: 'list' | 'form' = editingUid !== null || isNewSongRoute ? 'form' : 'list';
  // #187: n opens Add a song from the Songlist; Esc on a song goes back exactly like
  // "← Back to songlist" (backToList: saves the last edit first, and the empty-title
  // blocker still asks), also with the cursor in a field — it is nearly always in one.
  // An Escape a combobox used to close its list is theirs (preventDefault).
  useKeyboardShortcut('n', () => navigate('/songs/new'), { enabled: page === 'list' && !loading });
  useKeyboardShortcut('Escape', () => { void backToList(); }, { enabled: page === 'form', inFields: true });
  // Which song uid the `form` currently represents ('__new__' = the blank add draft,
  // undefined = nothing). Lets the load effect skip rebuilding the form when the URL
  // already matches it — e.g. right after an auto-create, so live typing isn't clobbered.
  const loadedFormUidRef = useRef<string | null | undefined>(undefined);
  // Live pathname + mount flag, read by the in-flight-create guard so it decides
  // "did the user leave /songs/new?" against the CURRENT location, not a value frozen
  // in the closure when the debounce fired (code-review 18.2).
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;
  const isMountedRef = useRef(true);
  // Set true in SETUP (not just default) so StrictMode's mount→unmount→mount in dev —
  // whose cleanup flips it false — leaves it true after the re-mount. Otherwise the
  // in-flight-create guard reads a permanently-false mount flag and skips the
  // add→edit navigate, stranding the form in add mode (self-duplicate on every title).
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);
  // True while a DELIBERATE delete-then-navigate is in progress, so the empty-title
  // useBlocker doesn't fire a second "no title" popup on top of the delete (the leave
  // is intentional — the song is being removed). Read live in the blocker predicate.
  const deletingRef = useRef(false);
  // Songs deleted from their form: a save still in flight for one, failing after, says nothing
  // (the song is gone on purpose, #392).
  const deletedUidsRef = useRef(new Set<string>());
  // A failed save on the way out waits here until the form is gone, then is said (#392).
  const leaveToastRef = useRef<string | null>(null);
  const sayLeaveToast = () => {
    if (leaveToastRef.current === null) return;
    toast.error(leaveToastRef.current);
    leaveToastRef.current = null;
  };
  useEffect(sayLeaveToast, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => sayLeaveToast, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeFilterState = {
    instrumentFilter,
    myInstrumentFilter,
    instrumentDifficultyFilter,
    capoFilter,
    tuningFilter,
    keyFilter,
    bpmMinFilter,
    bpmMaxFilter,
    pitchStandardMinFilter,
    pitchStandardMaxFilter,
    timeSignatureFilter,
    modeFilter,
    languageFilters,
    playlistFilter,
    techniqueFilters,
    genreFilters,
  };
  // #188: the chips under the search field; the names come from what the sidebar lists.
  const activeFilterChips = describeActiveFilters(activeFilterState, {
    playlists,
    myInstruments,
    tunings: tuningFilterOptionsFor(instrumentFilter),
  });
  // #195: single source of truth — the mobile "Filters · N" badge counts the chips the
  // user sees (three genres = 3).
  const activeFilterCount = activeFilterChips.length;
  // #198: the sidebar layout; a section holding an active filter always shows.
  const sectionsWithActiveFilter = new Set(activeFilterChips.map(chip => sectionOfFilter(chip.remove.filter)));
  const filterSections = useFilterSectionsLayout(sectionsWithActiveFilter);

  const clearAllFilters = () => {
    setInstrumentFilter('');
    setMyInstrumentFilter('');
    setInstrumentDifficultyFilter('');
    setCapoFilter('');
    setInstrumentMatchMode('all');
    setTechniqueFilters(new Set());
    setTechniqueMatchMode('all');
    setGenreFilters(new Set());
    setGenreMatchMode('all');
    setTuningFilter('');
    setKeyFilter('');
    setBpmMinFilter('');
    setBpmMaxFilter('');
    setPitchStandardMinFilter('');
    setPitchStandardMaxFilter('');
    setTimeSignatureFilter('');
    setModeFilter('');
    setLanguageFilters(new Set());
    setLanguageMatchMode('all');
    setPlaylistFilter('');
  };



  // #188: a chip's ✕ clears just its filter. Clearing the song instrument relies on the
  // existing cascade (capo, tuning, difficulty and techniques follow it).
  const removeFilterChip = ({ remove }: ActiveFilterChip) => {
    switch (remove.filter) {
      case 'instrument':
        // Clear the dependent filters in the SAME render as the instrument: the cascade
        // effect would only do it one render later, and focus would land on a chip
        // ("Up to 3 ★", "Capo 2"…) that is about to vanish (#195 review).
        setInstrumentFilter('');
        setInstrumentDifficultyFilter('');
        setCapoFilter('');
        setTuningFilter('');
        setTechniqueFilters(new Set());
        break;
      case 'myInstrument': setMyInstrumentFilter(''); break;
      case 'playlist': setPlaylistFilter(''); break;
      case 'difficulty': setInstrumentDifficultyFilter(''); break;
      case 'capo': setCapoFilter(''); break;
      case 'tuning': setTuningFilter(''); break;
      case 'technique': setTechniqueFilters(prev => withoutValue(prev, remove.value)); break;
      case 'genre': setGenreFilters(prev => withoutValue(prev, remove.value)); break;
      case 'language': setLanguageFilters(prev => withoutValue(prev, remove.value)); break;
      case 'key': setKeyFilter(''); break;
      case 'mode': setModeFilter(''); break;
      case 'timeSignature': setTimeSignatureFilter(''); break;
      case 'bpm': setBpmMinFilter(''); setBpmMaxFilter(''); break;
      case 'pitch': setPitchStandardMinFilter(''); setPitchStandardMaxFilter(''); break;
      default: remove satisfies never; // a new kind of chip must say how it is removed
    }
  };

  // #198: removing a sidebar section clears its active filters (as their chips' ✕ would).
  const removeFilterSection = (id: FilterSectionId) => {
    filterSections.remove(id);
    activeFilterChips.filter(chip => sectionOfFilter(chip.remove.filter) === id).forEach(removeFilterChip);
  };

  const toggleTechniqueFilter = (technique: string) => {
    setTechniqueFilters(prev => {
      const next = new Set(prev);
      if (next.has(technique)) next.delete(technique);
      else next.add(technique);
      return next;
    });
  };

  const toggleGenreFilter = (genre: string) => {
    setGenreFilters(prev => {
      const next = new Set(prev);
      if (next.has(genre)) next.delete(genre);
      else next.add(genre);
      return next;
    });
  };

  // #290: a sidebar module's "Clear" empties it (toggling '' used to add an empty value).
  const clearTechniqueFilters = () => setTechniqueFilters(new Set());
  const clearGenreFilters = () => setGenreFilters(new Set());
  const clearLanguageFilters = () => setLanguageFilters(new Set());

  const toggleLanguageFilter = (language: string) => {
    setLanguageFilters(prev => {
      const next = new Set(prev);
      if (next.has(language)) next.delete(language);
      else next.add(language);
      return next;
    });
  };

  // Story 18.2: the "Songs" header link now just navigates to /songs (the list route)
  // — no more location.state resetToList mechanism. Leaving the form flushes via the
  // unmount-flush effect + useBlocker; the URL is the source of truth.

  const artistAliases = useArtistAliases();

  // #244: the list's plays in ONE request — each song's latest play per instrument, which is
  // all the list shows and sorts by. It succeeds or fails as a whole: on failure every asked
  // song's plays are unknown ("?"), never taken for "never played" (#242).
  const fetchLastPlays = async (uids: string[]): Promise<PlaysRound> => {
    const plays = new Map<string, SongPlay[]>();
    try {
      const bySong = await songPlayService.getLastPlays();
      uids.forEach(uid => plays.set(uid, bySong[uid] ?? []));
      return { plays, failed: new Set<string>() };
    } catch (err) {
      console.error('Failed to load the last plays:', err);
      return { plays, failed: new Set(uids) };
    }
  };

  // #242: what one round of plays requests learned, merged into the page: the songs that
  // answered are known, the ones that failed are unknown.
  const applyPlays = (asked: string[], { plays, failed }: PlaysRound) => {
    const answered = asked.filter(uid => !failed.has(uid));
    setSongPlays(prev => {
      const next = new Map(prev);
      answered.forEach(uid => next.set(uid, plays.get(uid) ?? []));
      return next;
    });
    setUnknownPlays(prev => {
      const next = new Set(prev);
      answered.forEach(uid => next.delete(uid));
      failed.forEach(uid => next.add(uid));
      return next;
    });
  };

  // A song's page: its own request, for its whole history — the truth for that song (#242).
  const loadEditingSongPlays = async (uid: string, isCurrent: () => boolean = () => true) => {
    try {
      const plays = await songPlayService.getPlays(uid);
      if (!isCurrent()) return;
      setEditingSongPlays(plays);
      applyPlays([uid], { plays: new Map([[uid, plays]]), failed: new Set() });
    } catch (err) {
      console.error('Error loading editing data:', err);
      if (isCurrent()) applyPlays([uid], { plays: new Map(), failed: new Set([uid]) });
    }
  };

  // The list's unknown plays, asked again in the one request — the answer dropped if the songs
  // reloaded meanwhile (that load's answer is the newer one). Retry and bulk marking use it.
  const refetchUnknownPlays = async () => {
    const songsRequest = songsRequestRef.current;
    const asked = [...unknownPlays];
    if (asked.length === 0) return;
    const result = await fetchLastPlays(asked);
    if (songsRequest === songsRequestRef.current) applyPlays(asked, result);
  };

  // #242: Retry asks again only for the plays that didn't load — once at a time. On a song's
  // page, its own whole history; on the list, the one request.
  const retryingPlaysRef = useRef(false);
  const retryPlays = async () => {
    if (retryingPlaysRef.current) return;
    retryingPlaysRef.current = true;
    const openSong = editingUidRef.current;
    try {
      if (openSong) {
        await loadEditingSongPlays(openSong, () => editingUidRef.current === openSong);
      } else {
        await refetchUnknownPlays();
      }
    } finally {
      retryingPlaysRef.current = false;
    }
  };

  // #224: the one way the songs load — on opening the list, on coming back to it, and on Retry.
  // A reload never takes back a list already loaded (same rule as the playlists): the skeleton
  // and the failed-load block only stand for a page that has no list yet, and a failed reload
  // keeps the list shown. Only the latest request's answer counts (StrictMode, quick returns).
  const songsRequestRef = useRef(0);
  const songsLoadedRef = useRef(false);
  const loadSongs = useCallback(async () => {
    const request = ++songsRequestRef.current;
    const latest = () => request === songsRequestRef.current;
    if (!songsLoadedRef.current) setLoading(true);
    try {
      const data = await songService.getAllSongs();
      if (!latest()) return;
      songsLoadedRef.current = true;
      setSongs(data);
      setSongsLoaded(true);
      setLoadFailed(false);
      // The open song is left out: its page's own request is the truth for it (#242).
      const openSong = editingUidRef.current;
      const { plays: playsMap, failed } = await fetchLastPlays(data.map(song => song.uid).filter(uid => uid !== openSong));
      if (latest()) {
        setSongPlays(prev => {
          if (openSong && prev.has(openSong)) playsMap.set(openSong, prev.get(openSong)!);
          return playsMap;
        });
        setUnknownPlays(prev => {
          if (openSong && prev.has(openSong)) failed.add(openSong);
          return failed;
        });
      }
    } catch (err) {
      if (!latest()) return;
      console.error(err);
      if (!songsLoadedRef.current) setLoadFailed(true);
    } finally {
      if (latest()) setLoading(false);
    }
  }, []);

  // #242: the user's instruments (the My instrument filter and pickers); a failure is said in
  // the page's notice, not taken for "no instruments".
  const [instrumentsFailed, setInstrumentsFailed] = useState(false);
  // Only the latest request's answer counts (StrictMode mounts twice; Retry can be clicked twice).
  const instrumentsRequestRef = useRef(0);
  const loadMyInstruments = useCallback(async () => {
    const request = ++instrumentsRequestRef.current;
    try {
      const list = await instrumentService.getAll();
      if (request !== instrumentsRequestRef.current) return;
      setMyInstruments(list);
      setInstrumentsFailed(false);
    } catch (err) {
      if (request !== instrumentsRequestRef.current) return;
      console.error(err);
      setInstrumentsFailed(true);
    }
  }, []);

  useEffect(() => {
    void loadMyInstruments();
  }, [loadMyInstruments]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsSidebarExpanded', sidebarExpanded ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [sidebarExpanded]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsInstrumentMatchMode', instrumentMatchMode);
    } catch { /* ignore */ }
  }, [instrumentMatchMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsInstrumentFilter', instrumentFilter);
    } catch { /* ignore */ }
  }, [instrumentFilter]);

  useEffect(() => {
    try {
      if (instrumentDifficultyFilter === '') {
        window.localStorage.removeItem('songsInstrumentDifficultyFilter');
      } else {
        window.localStorage.setItem('songsInstrumentDifficultyFilter', String(instrumentDifficultyFilter));
      }
    } catch { /* ignore */ }
  }, [instrumentDifficultyFilter]);

  useEffect(() => {
    try {
      if (capoFilter === '') {
        window.localStorage.removeItem('songsCapoFilter');
      } else {
        window.localStorage.setItem('songsCapoFilter', String(capoFilter));
      }
    } catch { /* ignore */ }
  }, [capoFilter]);

  useEffect(() => {
    if (instrumentFilter !== 'Guitar') {
      setCapoFilter('');
    }

    if (!instrumentFilter) {
      setInstrumentDifficultyFilter('');
      setTechniqueFilters(new Set());
      setTuningFilter('');
      return;
    }

    const allowedTechniques = new Set(instrumentTechniquesMap[instrumentFilter] || []);
    setTechniqueFilters(prev => {
      const next = new Set(Array.from(prev).filter(t => allowedTechniques.has(t)));
      const isSame = next.size === prev.size && Array.from(next).every(t => prev.has(t));
      return isSame ? prev : next;
    });

    const allowedTunings = new Set(tuningFilterOptionsFor(instrumentFilter).map(t => t.value));
    setTuningFilter(prev => (prev && !allowedTunings.has(prev) ? '' : prev));
  }, [instrumentFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsMyInstrumentFilter', myInstrumentFilter);
    } catch { /* ignore */ }
  }, [myInstrumentFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsFiltersAccordionOpen', filtersAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [filtersAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTuningAccordionOpen', tuningAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [tuningAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsDifficultyAccordionOpen', difficultyAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [difficultyAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsCapoAccordionOpen', capoAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [capoAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsKeyAccordionOpen', keyAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [keyAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsBpmAccordionOpen', bpmAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [bpmAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsPitchAccordionOpen', pitchAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [pitchAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTimeSignatureAccordionOpen', timeSignatureAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [timeSignatureAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsModeAccordionOpen', modeAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [modeAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTechniqueFilters', JSON.stringify(Array.from(techniqueFilters)));
    } catch { /* ignore */ }
  }, [techniqueFilters]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTechniqueMatchMode', techniqueMatchMode);
    } catch { /* ignore */ }
  }, [techniqueMatchMode]);

    useEffect(() => {
      try {
        window.localStorage.setItem('songsGenreFilters', JSON.stringify(Array.from(genreFilters)));
      } catch { /* ignore */ }
    }, [genreFilters]);

    useEffect(() => {
      try {
        window.localStorage.setItem('songsGenreMatchMode', genreMatchMode);
      } catch { /* ignore */ }
    }, [genreMatchMode]);

    useEffect(() => {
      try {
        window.localStorage.setItem('songsGenreAccordionOpen', genreAccordionOpen ? 'true' : 'false');
      } catch { /* ignore */ }
    }, [genreAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTechniqueAccordionOpen', techniqueAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [techniqueAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsSortColumn', sortColumn ?? '');
    } catch { /* ignore */ }
  }, [sortColumn]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsSortDirection', sortDirection);
    } catch { /* ignore */ }
  }, [sortDirection]);

  // Opening the page (the list or a song: the form needs the songs too, e.g. for duplicates),
  // and coming back to the list from a song: (re)load the songs and playlists.
  const openedRef = useRef(false);
  useEffect(() => {
    const opening = !openedRef.current;
    openedRef.current = true;
    if (opening || page === 'list') {
      void loadSongs();
      void loadPlaylists();
    }
  }, [page, loadSongs]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsSearchQuery', searchQuery);
    } catch { /* ignore */ }
  }, [searchQuery]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTuningFilter', tuningFilter);
    } catch { /* ignore */ }
  }, [tuningFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsKeyFilter', keyFilter);
    } catch { /* ignore */ }
  }, [keyFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsBpmMinFilter', bpmMinFilter);
    } catch { /* ignore */ }
  }, [bpmMinFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsBpmMaxFilter', bpmMaxFilter);
    } catch { /* ignore */ }
  }, [bpmMaxFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsPitchStandardMinFilter', pitchStandardMinFilter);
    } catch { /* ignore */ }
  }, [pitchStandardMinFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsPitchStandardMaxFilter', pitchStandardMaxFilter);
    } catch { /* ignore */ }
  }, [pitchStandardMaxFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsTimeSignatureFilter', timeSignatureFilter);
    } catch { /* ignore */ }
  }, [timeSignatureFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsModeFilter', modeFilter);
    } catch { /* ignore */ }
  }, [modeFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsLanguageFilters', JSON.stringify(Array.from(languageFilters)));
    } catch { /* ignore */ }
  }, [languageFilters]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsLanguageMatchMode', languageMatchMode);
    } catch { /* ignore */ }
  }, [languageMatchMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsLanguageAccordionOpen', languageAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [languageAccordionOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsPlaylistFilter', playlistFilter);
    } catch { /* ignore */ }
  }, [playlistFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('songsPlaylistAccordionOpen', playlistAccordionOpen ? 'true' : 'false');
    } catch { /* ignore */ }
  }, [playlistAccordionOpen]);

  // Story 18.2: build the form from a loaded Song (list click / deep-link fetch).
  const buildFormFromSong = (song: Song, fromDuplicate: boolean): void => {
    const builtForm: CreateSongDTO = {
      ...song,
      capo: normalizeCapoValue(song.capo),
      instrument: instrumentsOf(song),
      technique: Array.isArray(song.technique) ? song.technique : [],
      language: listOf(song.language),
      genre: listOf(song.genre),
    };
    setForm(builtForm);
    setEditBaselineJson(JSON.stringify(builtForm));
    setSaveStatus('idle');
    setLastSavedAt(null);
    conflictKeyRef.current = null;
    setMetadataSource(null);
    setCameFromDuplicate(fromDuplicate);
    setNotFound(false);
    setFormReady(true); // the form now represents a real, loaded editing target
  };

  // Story 18.2 — the open target is driven by the URL. Build the form when it changes,
  // UNLESS the form already represents it (loadedFormUidRef) — so an auto-create
  // navigate('/songs/:uid') doesn't reload & clobber the just-typed form.
  useEffect(() => {
    if (page === 'list') { loadedFormUidRef.current = undefined; setNotFound(false); setFormReady(false); deletingRef.current = false; setAddBaselineJson(null); return; }
    if (isNewSongRoute) {
      if (loadedFormUidRef.current !== '__new__') {
        // #192: a title prefilled from an empty search isn't a user edit — it becomes the
        // add baseline, so nothing is auto-created until the user changes something.
        const prefillTitle = (location.state as { prefillTitle?: string } | null)?.prefillTitle?.trim();
        const start = prefillTitle ? { ...initialSong, title: prefillTitle } : initialSong;
        setForm(start);
        setAddBaselineJson(prefillTitle ? JSON.stringify(start) : null);
        setEditBaselineJson(null);
        setSaveStatus('idle');
        setLastSavedAt(null);
        setMetadataSource(null);
        setCameFromDuplicate(false);
        setNotFound(false);
        setFormReady(false); // add draft, no editing session yet (editingUid === null)
        conflictKeyRef.current = null;
        loadedFormUidRef.current = '__new__';
      }
      return;
    }
    // /songs/:uid — edit. Skip if the form already matches (just created / already open).
    if (loadedFormUidRef.current === editingUid) return;
    const record = songs.find(s => s.uid === editingUid);
    const fromDuplicate = !!(location.state as { fromDuplicate?: boolean } | null)?.fromDuplicate;
    if (record) {
      buildFormFromSong(record, fromDuplicate);
      loadedFormUidRef.current = editingUid;
      return;
    }
    // Not in the loaded list → deep-link. Mark as loaded up-front so a later `songs`
    // change doesn't re-fetch (and clobber a 404). The form isn't ready until this
    // resolves, so the empty-title guards stay disarmed meanwhile (no spurious delete).
    // If the effect is torn down BEFORE resolving (StrictMode double-invoke, uid change),
    // roll the marker back so the re-run actually refetches instead of skipping forever.
    loadedFormUidRef.current = editingUid;
    setFormReady(false);
    setNotFound(false);
    let cancelled = false;
    let settled = false;
    songService.getSong(editingUid as string)
      .then(song => { if (!cancelled) { settled = true; buildFormFromSong(song, false); } })
      .catch(() => { if (!cancelled) { settled = true; setNotFound(true); } });
    return () => { cancelled = true; if (!settled) loadedFormUidRef.current = undefined; };
    // buildFormFromSong is stable enough; deps cover the URL target + the songs list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, isNewSongRoute, editingUid, songs, location.state]);

  // Load the plays of the song being edited: once per song, not on every playlist change.
  // #242: this answer is the truth for this song — loaded, it is known (even if the list's
  // request had failed); failed, it is unknown ("?" and the notice), never "never played".
  useEffect(() => {
    if (!editingUid) return;
    let current = true;
    void loadEditingSongPlays(editingUid, () => current);
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadEditingSongPlays only sets state; the effect follows the open song
  }, [editingUid]);

  // The server's answer replaces what the page holds, so membership never drifts from it.
  const upsertPlaylist = (playlist: Playlist) => {
    upsertedSinceLoadRef.current.set(playlist.uid, playlist);
    setPlaylists(prev => (prev.some(p => p.uid === playlist.uid)
      ? prev.map(p => (p.uid === playlist.uid ? playlist : p))
      : [playlist, ...prev]));
  };

  // #60 / #92: ticks are saved as they are clicked, the last click winning.
  const {
    togglePlaylist: handleTogglePlaylist,
    savingPlaylistUids,
    slowPlaylistUids,
    withClicksBeingSaved,
  } = usePlaylistMembership({
    openSongUid: editingUid,
    openSongUidRef: editingUidRef,
    selectedPlaylistUids,
    setSelectedPlaylistUids,
    onSaved: upsertPlaylist,
    onFailed: () => {
      toast.error("Couldn't update the playlist.");
    },
  });

  // Seed the playlists of the song being edited
  useEffect(() => {
    if (!editingUid) {
      setEditingSongPlays([]);
      setSelectedPlaylistUids(new Set());
      seededPlaylistsForEditRef.current = null;
      clearedPlaylistsForEditRef.current = null;
      return;
    }

    // Seed the playlist selection from persisted membership ONCE per edit session.
    // Re-seeding on every `playlists` change would clobber unsaved toggles and the
    // just-created / 409-selected playlist (story 10.2 set `playlists` mid-edit).
    // #56: seed once the list is loaded, empty or not, and not before: a playlist created
    // while it loads or after it failed must not lock the seed, or a later Retry would
    // leave the song's other playlists unticked.
    if (seededPlaylistsForEditRef.current === editingUid) return;
    if (playlistsLoadStatus === 'loaded') {
      const songPlaylists = playlists.filter(pl => pl.songUids?.includes(editingUid));
      // A click still being saved (the song was closed and reopened meanwhile) wins (#60).
      setSelectedPlaylistUids(withClicksBeingSaved(editingUid, new Set(songPlaylists.map(pl => pl.uid))));
      seededPlaylistsForEditRef.current = editingUid;
    } else if (clearedPlaylistsForEditRef.current !== editingUid) {
      // Not loaded yet: start this song empty once, keeping what is created meanwhile.
      setSelectedPlaylistUids(new Set());
      clearedPlaylistsForEditRef.current = editingUid;
    }
  }, [editingUid, playlists, playlistsLoadStatus, withClicksBeingSaved]);






  // Select a playlist (existing or just-created) into the edited song and reset
  // the picker's search — shared by the create flow and its 409 fallback.
  const selectPlaylistIntoSong = (playlist: Playlist, songUid: string) => {
    upsertPlaylist(playlist);
    if (editingUidRef.current !== songUid) return; // the answer is about a song no longer open
    setSelectedPlaylistUids(prev => withMember(prev, playlist.uid, true));
    setPlaylistSearchQuery('');
  };

  // Story 10.2: create a new playlist on the fly (with the edited song already in
  // it) without leaving the form. A 409 (a stale playlist list) adds the song
  // to the existing playlist instead of erroring (#55): only then is it selected.
  // In-flight guard (10-2 deferred): a fast double Enter/click would otherwise fire
  // two concurrent createPlaylist calls — the 2nd 409s and re-selects the 1st
  // (harmless given server-side uniqueness from 10.1, but a possible flicker).
  // Mirrors savingRef. Released in finally so a failure never wedges the picker.
  const creatingPlaylistRef = useRef(false);

  const addSongToExistingPlaylist = async (existing: Playlist, songUid: string) => {
    try {
      selectPlaylistIntoSong(await playlistService.addSongToPlaylist(existing.uid, songUid), songUid);
    } catch (err) {
      console.error(err);
      upsertPlaylist(existing); // listed, so the user can retry by choosing it
      toast.error("Couldn't update the playlist.");
    }
  };

  const handleCreatePlaylist = async (rawText: string) => {
    const name = rawText.trim();
    const songUid = editingUid; // the picker only exists on an open song
    if (!name || songUid === null) return;
    if (creatingPlaylistRef.current) return; // a create is already in flight
    creatingPlaylistRef.current = true;
    try {
      const created = await playlistService.createPlaylist({
        name,
        songUids: [songUid],
      });
      selectPlaylistIntoSong(created, songUid);
    } catch (err) {
      if (err instanceof PlaylistConflictError && err.existingPlaylist) {
        await addSongToExistingPlaylist(err.existingPlaylist, songUid);
        return;
      }
      toast.error("Couldn't create the playlist.");
    } finally {
      creatingPlaylistRef.current = false;
    }
  };

  // Story 13.1 + 17.2 + 19.7 — Auto-persist the current form WITHOUT leaving the screen,
  // via the shared useAutosave engine. ADD mode (editingUid === null) auto-CREATEs at the
  // debounce; EDIT mode auto-UPDATEs. The hook owns the in-flight guard + shared debounce
  // timer (a create and an update can never overlap, a pending save is always cancellable)
  // + the baseline no-op + the unmount flush; the callbacks below are the Song-specific
  // bits (payload shaping, the invisible add→edit transition, list reconciliation, the
  // duplicate rule, the server-409 handling).
  //   • Empty (trimmed) title  -> never persisted (a titleless form is not a song).
  //   • Duplicate (title+artist, client guard OR server 409) -> BLOCKED entirely,
  //     no create and no partial update (17.2 hardens 13.1). status 'conflict' + the
  //     SongForm banner tell the user nothing was written.
  //   • `lastPlayed` is server-managed -> never sent (HIGH from 13.1).
  // Story 17.2: the song identity key that last hit a server 409. Suppresses
  // re-firing a create on every keystroke when the 409 body carried no existing song
  // (so the client-side liveDuplicate guard couldn't pick it up). Cleared implicitly
  // by comparing against the current key — a differentiated title/artist no longer matches.
  const conflictKeyRef = useRef<string | null>(null);
  const foldedTitleArtistKey = (): string => songIdentityKey(form.title, form.artist);

  // `lastPlayed` is server-managed → never sent; empty collections normalized (HIGH 13.1).
  const buildAutosavePayload = (f: CreateSongDTO): UpdateSongDTO => {
    const payload: UpdateSongDTO = {
      ...f,
      instrument: f.instrument && f.instrument.length > 0 ? f.instrument : null,
      technique: f.technique && f.technique.length > 0 ? f.technique : [],
      genre: f.genre && f.genre.length > 0 ? f.genre : [],
      myInstrumentUid: f.myInstrumentUid ? f.myInstrumentUid : undefined,
      instrumentDifficulty: f.instrumentDifficulty || {},
      instrumentTuning: f.instrumentTuning || {},
    };
    delete payload.lastPlayed;
    return payload;
  };

  const { flush: flushAutoSave, savingRef } = useAutosave<CreateSongDTO>({
    form,
    editingUid,
    baseline: editBaselineJson,
    deps: [form, editingUid, editBaselineJson, addBaselineJson],
    minVisibleMs: 500, // keep "Saving…" perceptible even on an instant (local) save
    unmount: 'flush', // add mode CAN create on unmount (quitter = garder — the created song is kept)
    // Only on a form (#392 review): back on the list the page keeps the form's last state, and
    // add mode would otherwise create it as a new song (or hit the duplicate guard) 1.2 s later.
    scheduleWhen: () => page === 'form' && (
      editingUid === null
        ? !!form.title?.trim() && (addBaselineJson === null || JSON.stringify(form) !== addBaselineJson) // add: a title, and (if prefilled) a user change
        : editBaselineJson === null || JSON.stringify(form) !== editBaselineJson), // edit: only when diverged
    flushWhen: () => page === 'form' && (
      editingUid === null
        ? !!(form.title?.trim() && JSON.stringify(form) !== (addBaselineJson ?? JSON.stringify(initialSong)))
        : editBaselineJson !== null && JSON.stringify(form) !== editBaselineJson),
    blockedStatus: () => {
      // Emptied title → clear the stale "Saved ✓" (nothing is persisted for a titleless form).
      if (!form.title?.trim()) return 'idle';
      // Symmetric duplicate block (17.2): a client-side live dup OR a remembered server 409.
      if (liveDuplicate || conflictKeyRef.current === foldedTitleArtistKey()) return 'conflict';
      return null;
    },
    setSaveStatus,
    onCreate: async (f, snapshot) => {
      // Auto-create, then the INVISIBLE add→edit transition: inject the song, flip to edit
      // mode, seed the baseline. The panel stays, no reload — later keystrokes UPDATE.
      const created = await songService.createSong(buildAutosavePayload(f) as CreateSongDTO);
      setSongs(prev => (prev.some(s => s.uid === created.uid) ? prev : [created, ...prev]));
      if (!isMountedRef.current || pathnameRef.current !== '/songs/new') {
        // The user left /songs/new while this create was in flight (quitter = garder):
        // keep the created song in the list, but DON'T yank them back to it. Checked
        // against the LIVE location/mount (refs), not the frozen closure value — else
        // leaving via a header link / browser Back would drag them into the new song.
        return { finalize: false };
      }
      // Seed the baseline + mark the form as representing the new uid BEFORE navigating,
      // so the build-form effect skips reloading (no clobber of live typing), then replace
      // /songs/new → /songs/:uid.
      setEditBaselineJson(snapshot);
      loadedFormUidRef.current = created.uid;
      setFormReady(true); // now a real editing session (empty-title guards may arm)
      setPlaylistFilter(''); // parity with the old create flow: keep the new song visible
      navigate('/songs/' + created.uid, { replace: true });
      return { finalize: true };
    },
    onUpdate: async (uid, f, snapshot) => {
      const updatedSong = await songService.updateSong(uid, buildAutosavePayload(f));
      setSongs(prev => prev.map(song => (song.uid === uid ? updatedSong : song)));
      setEditBaselineJson(snapshot);
    },
    onStatusSaved: () => {
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    },
    onError: (err) => {
      // Server-authoritative duplicate (stale client list raced the unique index):
      // block, reconcile the local list so the client guard now sees it too, and
      // surface the conflict — retrying wouldn't help until the user differentiates.
      if (err instanceof SongConflictError) {
        const existing = err.existingSong;
        if (existing) {
          setSongs(prev => (prev.some(s => s.uid === existing.uid) ? prev : [existing, ...prev]));
        }
        // Remember this collision so we don't re-fire a create/update on every
        // keystroke — even when the 409 body carried no song to reconcile locally.
        conflictKeyRef.current = foldedTitleArtistKey();
        return 'conflict';
      }
      console.error(err);
      return 'error'; // ⚠️ Not saved — retried on the next edit
    },
    // #390 / #392: the form is gone (any way out), so a lost change is said, naming the song as
    // typed. An emptied title ('idle') is the "This song has no title" window's business.
    // The list and every song's form are one page: the form is gone once the path isn't its own
    // (the list, another song, another page).
    isFormGone: uid => pathnameRef.current !== (uid === null ? '/songs/new' : `/songs/${uid}`),
    onNotSavedAfterLeaving: (reason, f, uid) => {
      if (reason !== 'conflict' && reason !== 'error') return;
      if (uid !== null && deletedUidsRef.current.has(uid)) return;
      const name = songLabel({ title: f.title ?? '', artist: f.artist });
      const message = reason === 'conflict'
        ? `Couldn't save your changes to "${name}": this song is already in your songlist.`
        : `Couldn't save your changes to "${name}".`;
      // Said once the form is gone: a toast raised on the form's page goes with it (#387), and
      // the browser's Back only leaves after this save, a moment later.
      const formPath = uid === null ? '/songs/new' : `/songs/${uid}`;
      if (!isMountedRef.current || pathnameRef.current !== formPath) toast.error(message);
      else leaveToastRef.current = message;
    },
  });

  // Story 21.2 (deferred fix) — before a Catalog Refresh reseeds the open form, make sure any
  // pending or in-flight autosave has LANDED. Otherwise the server refresh reads a stale DB row
  // (the just-typed personal edits not yet persisted), returns those old personal values, and
  // buildFormFromSong(updated) overwrites the form → the edits are lost. flushAutoSave() no-ops
  // over a save already in flight, so wait that one out first, then flush the debounced-but-unsent
  // change. Returns false only when a real save was attempted and FAILED → the banner cancels the
  // refresh rather than risk dropping the unsaved edits.
  const flushBeforeRefresh = async (): Promise<boolean> => {
    // Bounded wait so a hung request can't spin forever; after the cap we flush anyway.
    for (let i = 0; i < 100 && savingRef.current; i++) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return flushAutoSave();
  };

  // Story 17.2 — Seuil 1: a song is "fresh" if the only thing that ever happened to
  // it is the (now-emptied) title — no other field filled, no practice, no playlist.
  // Such a draft is deleted silently on leave; anything with value gets the popup.
  // Empty for the purpose of "did the user fill this?": null / undefined / '' /
  // empty array / empty object all count as no content. Lets a form rebuilt from a
  // server record (null vs '', {} vs missing) still read as untouched.
  const isEmptyValue = (v: unknown): boolean =>
    v === null || v === undefined || v === '' ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);

  const isFreshSong = (): boolean => {
    if (editingUid === null) return false;
    // Seuil 1 (17.2): "fresh" = the only thing that ever happened is the (now-emptied)
    // title — no other CONTENT field filled, no practice, no playlist. Compare content
    // only: the form may have been rebuilt from the server record, which carries
    // uid/userUid/timestamps and null-vs-'' quirks that an exact JSON compare would trip on.
    const f = form as Record<string, unknown>;
    const contentFilled =
      !isEmptyValue(f.bpm) || !isEmptyValue(f.durationSeconds) || !isEmptyValue(f.key) ||
      !isEmptyValue(f.capo) || !isEmptyValue(f.notes) || !isEmptyValue(f.instrument) ||
      !isEmptyValue(f.instrumentDifficulty) || !isEmptyValue(f.instrumentTuning) ||
      !isEmptyValue(f.artist) || !isEmptyValue(f.album) || !isEmptyValue(f.language) ||
      !isEmptyValue(f.genre) || !isEmptyValue(f.technique) || !isEmptyValue(f.timeSignature) ||
      !isEmptyValue(f.mode) || !isEmptyValue(f.streamingLinks) || !isEmptyValue(f.instrumentLinks) ||
      !isEmptyValue(f.myInstrumentUid) ||
      // pitchStandard has a non-empty default (440); only a deviation counts as filled.
      (!isEmptyValue(f.pitchStandard) && f.pitchStandard !== 440);
    if (contentFilled) return false;
    if (editingSongPlays.length > 0) return false; // has practice history
    const record = songs.find(s => s.uid === editingUid);
    if (record?.lastPlayed) return false;
    if (playlists.some(pl => pl.songUids?.includes(editingUid))) return false; // in a playlist
    return true;
  };

  // Delete the song currently open in the form (its title was emptied). Rejects on failure:
  // the "no title" window then shows it and stays open (#352); the untitled draft's silent
  // clean-up catches it itself.
  const deleteEditingSong = async (): Promise<void> => {
    const uid = editingUid;
    if (uid === null) return;
    await songService.deleteSong(uid);
    deletedUidsRef.current.add(uid);
    setSongs(prev => prev.filter(s => s.uid !== uid));
  };

  // Story 18.2 — leaving a song whose title is empty is intercepted by useBlocker
  // (data-router), which — unlike the removed 17.2 custom guard — ALSO catches the
  // browser Back button / popstate. Block only when leaving the form (route change)
  // with an editing song and an empty title.
  // #392: also with an edit not saved yet, whatever the way out ("← Songlist", Escape, a menu
  // link, Back): it is saved first, then the leave goes on — and a save that doesn't go
  // through is said (onNotSavedAfterLeaving). Back used to drop it without a word.
  const hasUnsavedEdit = () => editBaselineJson !== null && JSON.stringify(form) !== editBaselineJson;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      page === 'form' &&
      editingUid !== null &&
      formReady && // only a genuinely loaded edit session — never a loading/404 form
      !deletingRef.current && // a deliberate delete-then-navigate isn't a guarded leave
      (!form.title?.trim() || hasUnsavedEdit()) &&
      currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (form.title?.trim()) {
      void flushAutoSave({ leaving: true }).then(() => blocker.proceed());
      return;
    }
    // Fresh titleless draft → delete it silently and let the navigation proceed;
    // a song with value → ask before leaving (the ConfirmDialog resolves the blocker).
    if (isFreshSong()) {
      // Best-effort: a failed delete still lets the user leave — the song keeps its last server value.
      void deleteEditingSong().catch(err => console.error(err)).then(() => blocker.proceed());
    } else {
      setEmptyTitleDialogOpen(true);
    }
    // isFreshSong/deleteEditingSong read live state; re-run only on blocker transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocker]);

  // Story 17.2 — the one exit useBlocker can't intercept (browser refresh / tab close)
  // gets the native beforeunload prompt while a titleless draft is open.
  useEffect(() => {
    if (editingUid === null || !formReady || form.title?.trim()) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [editingUid, formReady, form.title]);

  // Story 18.2: leave the form via the URL. Flush a pending (non-empty) edit first;
  // the empty-title case is handled by useBlocker (fires on this navigation).
  const backToList = async (): Promise<void> => {
    // An edit not saved yet is saved on the way (the leave guard above, #392).
    navigate('/songs');
  };

  // The actual mark — reads the song server-side, so the form must be saved
  // first for fresh fields (e.g. duration) to count.
  const performMarkAsPlayed = async (instrumentType: string) => {
    if (!editingUid) return false;
    try {
      setLoading(true);
      setNoDurationNotice(null);
      // The play's day is the device's local date (FR19/FR21), never the server clock
      const marked = await songPlayService.markPlayed(editingUid, { instrumentType, playedOn: formatLocalDate(new Date()) });
      setNoDurationNotice(marked?.noDuration ? { kind: 'song' } : null);
      const plays = await songPlayService.getPlays(editingUid);
      setEditingSongPlays(plays);
      // Keep the list-wide plays map in sync too, otherwise the "last played"
      // sort reads stale data after a mark from the edit panel
      setSongPlays(prev => new Map(prev).set(editingUid, plays));
      // #242: its whole history just loaded — no longer unknown.
      setUnknownPlays(prev => { const next = new Set(prev); next.delete(editingUid); return next; });
      const now = new Date().toISOString();
      await songService.updateSong(editingUid, { lastPlayed: now });
      // Update the song in the list
      setSongs(songs.map(song =>
        song.uid === editingUid ? { ...song, lastPlayed: now } : song
      ));
      // #327: feedback even when the instrument's row is out of view.
      toast.success(`Marked as played on ${instrumentType}.`);
      return true;
    } catch (err) {
      toast.error(`Couldn't mark the song as played on ${instrumentType}.`);
      console.error(err);
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Story 13.1: under auto-save the form is always persisted, so "Mark as played"
  // marks right away — the old "unsaved changes" guard/dialog is obsolete. Flush
  // any pending edit first so the server-side mark reads fresh fields (e.g. duration).
  // Resolves to whether the play was recorded: the button celebrates then (#344).
  const handleMarkAsPlayedNow = async (instrumentType: string) => {
    if (!editingUid) return false;
    await flushAutoSave();
    return performMarkAsPlayed(instrumentType);
  };

  // Update suggested albums when artist changes
  useEffect(() => {
    if (!form.artist) {
      setSuggestedAlbums([]);
      return;
    }
    // Get all unique albums from songs with the same artist
    const artistAlbums = songs
      .filter(song => song.artist?.toLowerCase().trim() === form.artist?.toLowerCase().trim())
      .map(song => song.album)
      .filter((album): album is string => !!album && album.trim() !== '')
      .reduce((unique, album) => {
        if (!unique.includes(album)) {
          unique.push(album);
        }
        return unique;
      }, [] as string[])
      .sort();
    setSuggestedAlbums(artistAlbums);
  }, [form.artist, songs]);

  // Update suggested artists when songs change
  useEffect(() => {
    const artists = songs
      .map(song => song.artist)
      .filter((artist): artist is string => !!artist && artist.trim() !== '')
      .reduce((unique, artist) => {
        if (!unique.includes(artist)) {
          unique.push(artist);
        }
        return unique;
      }, [] as string[])
      .sort();
    setSuggestedArtists(artists);
  }, [songs]);

  useEffect(() => {
    const languages = songs
      .flatMap(song => listOf(song.language))
      .filter((language): language is string => !!language && language.trim() !== '')
      .reduce((unique, language) => {
        if (!unique.includes(language)) {
          unique.push(language);
        }
        return unique;
      }, [] as string[])
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    setLanguageFilterOptions(languages);
  }, [songs]);

  useEffect(() => {
    const genres = songs
      .flatMap(song => listOf(song.genre))
      .filter((genre): genre is string => !!genre && genre.trim() !== '')
      .reduce((unique, genre) => {
        if (!unique.includes(genre)) {
          unique.push(genre);
        }
        return unique;
      }, [] as string[])
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    setAvailableGenres(genres);
  }, [songs]);

  // Resolves to whether every play was recorded: the bar's button celebrates then (#350).
  const handleMarkSelectedAsPlayedNow = async () => {
    setLoading(true);
    setNoDurationNotice(null);
    const playedOn = formatLocalDate(new Date());
    // The "No instrument" sentinel is a filter, never a real instrument — don't persist it.
    const instrumentTypeForPlay = isRealInstrument(instrumentFilter) ? instrumentFilter : undefined;
    const total = selectedSongs.size;
    const newPlays: { songUid: string; play: SongPlay; lastPlayed: string }[] = [];
    const withoutDuration: string[] = [];
    let failed = false;
    try {
      // Serialize, do NOT Promise.all: concurrent marks for the same day +
      // instrument each find no session and each create one → duplicate day
      // sessions (find-or-create has no unique guard, and one cannot be added
      // since multiple sessions per day/instrument are legitimate). One at a
      // time also gives each song a distinct lastPlayed so the sort stays
      // orderable.
      try {
        for (const uid of Array.from(selectedSongs)) {
          const play = await songPlayService.markPlayed(uid, { instrumentType: instrumentTypeForPlay, playedOn });
          // Recorded from here on, whatever comes next: it counts as marked.
          const lastPlayed = new Date().toISOString();
          newPlays.push({ songUid: uid, play, lastPlayed });
          if (play?.noDuration) withoutDuration.push(uid);
          await songService.updateSong(uid, { lastPlayed });
        }
      } catch (err) {
        failed = true;
        console.error(err);
      }

      // What was recorded shows, even when the batch stopped half way (#350): the selection now
      // stays, and a retry must not mark those songs twice.
      if (newPlays.length) {
        const lastPlayedByUid = new Map(newPlays.map(({ songUid, lastPlayed }) => [songUid, lastPlayed]));
        setSongs(songs.map(song =>
          lastPlayedByUid.has(song.uid) ? { ...song, lastPlayed: lastPlayedByUid.get(song.uid) } : song
        ));
        setSongPlays(prev => {
          const next = new Map(prev);
          newPlays.forEach(({ songUid, play }) => {
            const existing = next.get(songUid) || [];
            next.set(songUid, [play, ...existing]);
          });
          return next;
        });
        if (withoutDuration.length) {
          setNoDurationNotice({ kind: 'list', songs: songs.filter(song => withoutDuration.includes(song.uid)) });
        }
        try {
          // #242 / #244: plays were unknown — ask again now (the new play alone isn't the history).
          await refetchUnknownPlays();
        } catch (err) {
          failed = true;
          console.error(err);
        }
      }

      const marked = newPlays.length;
      if (failed) {
        // The songs already marked leave the selection; the others stay, ready for a retry.
        songSelection.removeMany(newPlays.map(({ songUid }) => songUid));
        toast.error(markFailedMessage(marked, total, instrumentFilter));
        return false;
      }
      // #350: the songs stay selected (unlike Delete and Set instrument, a mark moves no song out
      // of a filter), so the bar stays: its button celebrates, and another bulk action can follow.
      // With the bar staying, the toast is what says it worked.
      toast.success(`${marked} ${plural(marked, 'song')} marked as played on ${instrumentFilter}.`);
      return true;
    } finally {
      setLoading(false);
    }
  };

  // #71: the songs come back from the server with their new instruments.
  const handleInstrumentAdded = ({ instrument, added, alreadyHad, songs: updated }: InstrumentAdded) => {
    const byUid = new Map(updated.map(song => [song.uid, song]));
    setSongs(prev => prev.map(song => byUid.get(song.uid) ?? song));
    // Songs that left a filtered view must not stay selected out of sight.
    songSelection.clear();
    if (added === 0) {
      toast.success(`Every selected song already had ${instrument}.`);
      return;
    }
    const message = `${instrument} added to ${added} ${plural(added, 'song')}.`;
    toast.success(alreadyHad > 0 ? `${message} ${alreadyHad} already had it.` : message);
  };

  // #360: a playlist created from the bulk Add to playlist, empty: the picked songs go in with
  // the others at Add. A 409 (a stale list) gives the playlist already named so (#55).
  const handleCreatePlaylistForSelection = async (rawName: string): Promise<Playlist | null> => {
    const name = rawName.trim();
    if (!name) return null;
    try {
      const created = await playlistService.createPlaylist({ name, songUids: [] });
      upsertPlaylist(created);
      return created;
    } catch (err) {
      if (err instanceof PlaylistConflictError && err.existingPlaylist) {
        upsertPlaylist(err.existingPlaylist);
        return err.existingPlaylist;
      }
      console.error(err);
      return null; // the window says so: a toast would sit under it
    }
  };

  // The bulk Add to playlist (#360): false on a failure, which the window tells (the page's
  // banner would sit under it).
  const handleApplySelectedToPlaylists = async (playlistUids: string[]): Promise<boolean> => {
    if (playlistUids.length === 0 || selectedSongs.size === 0) {
      closeBulkPlaylistWindow();
      return true;
    }

    try {
      setLoading(true);

      const selectedSongArray = Array.from(selectedSongs);

      // Use addSongToPlaylist to reuse server logic and avoid partial updates
      await Promise.all(
        playlistUids.flatMap(playlistUid =>
          selectedSongArray.map(songUid => playlistService.addSongToPlaylist(playlistUid, songUid))
        )
      );

      // Refresh playlists locally so counts reflect the change
      await loadPlaylists();

      closeBulkPlaylistWindow();
      toast.success(`Added to ${playlistUids.length} ${plural(playlistUids.length, 'playlist')}.`);
      return true;
    } catch (err) {
      console.error(err);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'bpm') {
      setForm({ ...form, bpm: value === '' ? null : Number(value) });
    } else if (name === 'capo') {
      setForm({ ...form, capo: normalizeCapoValue(value) });
    } else {
      setForm({ ...form, [name]: value });
    }
  };

  // Song duration is parsed (m:ss or decimal minutes) inside SongForm and
  // committed here as whole seconds, or null when cleared/unparseable.
  const setDurationSeconds = (seconds: number | null) => {
    setForm(prevForm => ({ ...prevForm, durationSeconds: seconds }));
  };

  // Removed unused toggleFormInstrument

  const toggleFormTechnique = (technique: string) => {
    setForm(prevForm => {
      const current = Array.isArray(prevForm.technique) ? prevForm.technique : (prevForm.technique ? [prevForm.technique] : []);
      const updated = current.includes(technique)
        ? current.filter(t => t !== technique)
        : [...current, technique];
      return { ...prevForm, technique: updated };
    });
  };

  const toggleFormGenre = (genre: string) => {
    setForm(prevForm => {
      const current = listOf(prevForm.genre);
      const updated = current.includes(genre)
        ? current.filter(g => g !== genre)
        : [...current, genre];
      return { ...prevForm, genre: updated };
    });
  };

  const toggleFormLanguage = (language: string) => {
    setForm(prevForm => {
      const current = listOf(prevForm.language);
      const updated = current.includes(language)
        ? current.filter(l => l !== language)
        : [...current, language];
      return { ...prevForm, language: updated };
    });
  };

  const setFormInstruments = (instruments: string[]) => {
    setForm(prevForm => {
      const nextDifficulty = { ...(prevForm.instrumentDifficulty || {}) } as Record<string, number | null>;
      Object.keys(nextDifficulty).forEach(key => {
        if (!instruments.includes(key)) {
          delete nextDifficulty[key];
        }
      });

      return {
        ...prevForm,
        instrument: instruments,
        instrumentDifficulty: nextDifficulty,
        capo: instruments.includes('Guitar') ? (prevForm.capo ?? null) : null,
      };
    });
  };

  const setInstrumentDifficulty = (instrumentType: string, difficulty: number | null) => {
    setForm(prevForm => {
      const next = { ...(prevForm.instrumentDifficulty || {}) } as Record<string, number | null>;
      if (difficulty === null || Number.isNaN(difficulty)) {
        delete next[instrumentType];
      } else {
        next[instrumentType] = difficulty;
      }
      return { ...prevForm, instrumentDifficulty: next };
    });
  };

  const setFormMyInstrumentUid = (uid: string | undefined) => {
    setForm(prevForm => ({ ...prevForm, myInstrumentUid: uid }));
  };

  const setFormTechniques = (techniques: string[]) => {
    setForm(prevForm => ({ ...prevForm, technique: techniques }));
  };

  const setInstrumentTuning = (
    instrumentType: string,
    tuning: string | null
  ) => {
    setForm(prev => {
      const next = { ...(prev.instrumentTuning || {}) };
      if (tuning === null || tuning === '') {
        delete next[instrumentType];
      } else {
        next[instrumentType] = tuning;
      }
      return { ...prev, instrumentTuning: next };
    });
  };

  // Removed unused setFormTuning

  const setInstrumentLinksForInstrument = (instrumentType: string, links: Array<{ label?: string; url: string }>) => {
    setForm(prev => ({
      ...prev,
      instrumentLinks: {
        ...(prev.instrumentLinks || {}),
        [instrumentType]: links
      }
    }));
  };

  const setStreamingLinks = (links: StreamingLink[]) => {
    setForm(prev => ({
      ...prev,
      streamingLinks: links
    }));
  };

  // Opens a song in the edit form. `fromDuplicate` is set when navigating here
  // from the add form's "already exists" link, so the edit screen can remind the
  // user their filters may be hiding it from the list.
  // Story 18.2: open a song = navigate to its route; the build-form effect loads it.
  // `fromDuplicate` (from the "already exists" link) rides in the router state.
  const openSongForEdit = (song: Song, fromDuplicate = false) => {
    navigate(`/songs/${song.uid}`, fromDuplicate ? { state: { fromDuplicate: true } } : undefined);
  };

  // Live "this song already exists" detection. Single source of truth: it drives
  // both the form warning AND the submit guard, so the two can never disagree.
  // Gate on title only (findDuplicateSong's own requirement); matching still needs
  // an exact artist match, so a song that has an artist only warns once that
  // artist is typed, and artist-less duplicates are covered too.
  // Works in edit mode as well: excludeUid skips the song being edited, and a
  // pre-existing twin is ignored while the identity is unchanged — so we only
  // flag a collision once the user actually renames a song into one.
  const liveDuplicate = useMemo(() => {
    if (!form.title?.trim()) return null;
    const match = findDuplicateSong(songs, { title: form.title, artist: form.artist }, editingUid);
    if (!match) return null;
    if (editingUid !== null) {
      const original = songs.find(song => song.uid === editingUid);
      if (original && findDuplicateSong([original], { title: form.title, artist: form.artist })) return null;
    }
    return match;
  }, [editingUid, songs, form.title, form.artist]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Story 17.2: there is no more Add/Save button — pressing Enter just flushes the
    // pending auto-save (CREATE in add mode, UPDATE in edit mode) and STAYS on the
    // song (no redirect). The debounce would have persisted it anyway.
    await flushAutoSave();
  };

  // handleEdit supprimé (non utilisé)

  const handleDelete = async (uid: string) => {
    setDeleteDialogOpen(true);
    setDeleteMode('single');
    setDeleteUid(uid);
  };

  // #352: a failure rejects, so the confirmation window shows it and stays open for a retry.
  const handleConfirmDelete = async (uidToDelete: string) => {
    try {
      setLoading(true);
      await songService.deleteSong(uidToDelete);
      setSongs(prev => prev.filter(song => song.uid !== uidToDelete));
      
      // Remove from selected songs if it was selected
      songSelection.removeMany([uidToDelete]);
      
      setDeleteDialogOpen(false);
      setDeleteUid(null);
      setDeleteMode(null);
      
      // Story 18.2: if we're editing the deleted song, go back to the list route.
      // Flag the leave as a deliberate delete so the empty-title blocker (the song's
      // title may be blank) doesn't pop a second "no title" dialog over this navigation.
      if (editingUid === uidToDelete) {
        deletingRef.current = true;
        deletedUidsRef.current.add(uidToDelete);
        navigate('/songs');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSelected = async () => {
    setDeleteDialogOpen(true);
    setDeleteMode('multiple');
  };

  // #352: the songs deleted leave the list and the selection even when others fail; the ones
  // left stay selected, and the window shows the failure and stays open for a retry.
  const handleConfirmDeleteSelected = async () => {
    try {
      setLoading(true);
      const uids = Array.from(selectedSongs);
      const results = await Promise.allSettled(uids.map(uid => songService.deleteSong(uid)));
      const deleted = new Set(uids.filter((_, i) => results[i].status === 'fulfilled'));
      setSongs(prev => prev.filter(song => !deleted.has(song.uid)));
      songSelection.removeMany(Array.from(deleted));
      const failure = results.find(r => r.status === 'rejected');
      if (failure) throw (failure as PromiseRejectedResult).reason;
      setDeleteDialogOpen(false);
      setDeleteMode(null);
    } finally {
      setLoading(false);
    }
  };

  const handleLookupMetadata = async () => {
    if (!form.title?.trim() || !form.artist?.trim()) {
      toast.success('Add an artist and a title to auto-fill.');
      return;
    }

    setMetadataLoading(true);
    try {
      const meta = await songService.lookupMetadata(form.title.trim(), form.artist.trim());
      setMetadataSource(meta?.source || null);

      // Check if meta has any useful data
      const hasUsefulData = meta && (
        meta.bpm || meta.key || meta.mode || meta.timeSignature || meta.album || meta.durationSeconds ||
        (Array.isArray(meta.genres) && meta.genres.length > 0)
      );

      if (!meta || (!hasUsefulData && meta.source === 'none')) {
        toast.success('No metadata found online.');
        return;
      }

      const mergedGenres = (Array.isArray(form.genre) && form.genre.length > 0)
        ? form.genre
        : (Array.isArray(meta.genres) && meta.genres.length > 0 ? meta.genres : form.genre);

      // Fill form with all available data from meta
      setForm(prev => ({
        ...prev,
        bpm: prev.bpm ?? meta.bpm ?? prev.bpm,
        key: prev.key || meta.key || '',
        mode: prev.mode || meta.mode || '',
        timeSignature: prev.timeSignature || meta.timeSignature || '',
        album: prev.album || meta.album || '',
        durationSeconds: prev.durationSeconds ?? meta.durationSeconds,
        genre: mergedGenres,
      }));
    } catch (err) {
      console.error('>>> Frontend: Error during lookup:', err);
      toast.error("Couldn't auto-fill right now. Try again later.");
    } finally {
      setMetadataLoading(false);
    }
  };

  const toggleSelectSong = songSelection.toggle;

  // Select-all is "replace": exactly the displayed (filtered) songs — matches the prior
  // `new Set(displayed)`, so a selection filtered out of view is dropped.
  const toggleSelectAll = () => {
    if (songSelection.anyDisplayedSelected(displayedUids)) songSelection.clear();
    else songSelection.selectOnly(displayedUids);
  };

  const sortedSongs = songs;

  const filteredSongs = applySongFilters(sortedSongs, {
    searchQuery,
    artistAliases,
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
  });

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const formatLastPlayed = (dateString: string | undefined) => {
    if (!dateString) return '-';
    
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    
    if (diffMinutes < 1) return 'just now';
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 0) return 'today';
    if (diffDays === 1) return 'yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const getLastPlayedForSong = (songUid: string): string | undefined => {
    const plays = songPlays.get(songUid) || [];
    if (plays.length === 0) return undefined;

    // When filtering by a real instrument type, find the last play for that type.
    // The "No instrument" sentinel is not a type, so fall through to all-instruments.
    if (isRealInstrument(instrumentFilter)) {
      const instrumentPlays = plays.filter(p => p.instrumentType === instrumentFilter);
      return instrumentPlays.length > 0 ? instrumentPlays[0].playedAt : undefined;
    }

    // Sinon, retourner le dernier play toutes instruments confondus
    return plays[0].playedAt;
  };

  // #242: what didn't load besides the songs, said once for the page (list and song form),
  // with a Retry that asks again only for that.
  // `plays`: whether the page's plays count — the list, or the open song's own (a new song has
  // none yet).
  const partialLoadNotice = ({ plays, className = '' }: { plays: boolean; className?: string }) => {
    const playsMissing = plays;
    const what = playsMissing && instrumentsFailed ? ['when your songs were last played, nor your instruments', 'when your songs were last played, and your instruments']
      : playsMissing ? ['when your songs were last played', 'when your songs were last played']
        : instrumentsFailed ? ['your instruments', 'your instruments']
          : null;
    const retry = () => {
      if (playsMissing) void retryPlays();
      if (instrumentsFailed) void loadMyInstruments();
    };
    return (
      <LiveNotice
        tone="warning"
        label="Partly loaded"
        className={className}
        action={what && (
          // A banner action: a normal button (#287). Named for what it loads: the page may
          // hold other Retry buttons (the songs list, the playlists).
          <button type="button" className="btn-secondary" aria-label={`Retry loading ${what[1]}`} onClick={retry}>Retry</button>
        )}
      >
        {what && `Couldn't load ${what[0]}.`}
      </LiveNotice>
    );
  };

  const sortByColumnFunc = (items: Song[]) => {
    if (!sortColumn) return items;

    return [...items].sort((a, b) => {
      // Special handling for lastPlayed to use instrument-filtered times from songPlays
      if (sortColumn === 'lastPlayed') {
        // #242: with an instrument chosen (the column shows dates), unknown plays go last,
        // whichever the direction. Without one the column shows no dates: order unchanged.
        // (#244: a list keeps a mix when the plays request failed, a song's page then loaded
        // its own, and the songs' reload on the way back failed.)
        const aUnknown = !!instrumentFilter && unknownPlays.has(a.uid);
        if (aUnknown !== (!!instrumentFilter && unknownPlays.has(b.uid))) return aUnknown ? 1 : -1;
        const aLastPlayed = getLastPlayedForSong(a.uid);
        const bLastPlayed = getLastPlayedForSong(b.uid);
        const aTime = aLastPlayed ? new Date(aLastPlayed).getTime() : 0;
        const bTime = bLastPlayed ? new Date(bLastPlayed).getTime() : 0;
        if (aTime !== bTime) return sortDirection === 'asc' ? aTime - bTime : bTime - aTime;
        // Tiebreak on the denormalized global lastPlayed: it carries distinct
        // real instants even when older per-instrument plays collide on the
        // same timestamp, so the sort never looks frozen
        const aGlobal = a.lastPlayed ? new Date(a.lastPlayed).getTime() : 0;
        const bGlobal = b.lastPlayed ? new Date(b.lastPlayed).getTime() : 0;
        return sortDirection === 'asc' ? aGlobal - bGlobal : bGlobal - aGlobal;
      }

      let aVal = (a as Record<string, unknown>)[sortColumn];
      let bVal = (b as Record<string, unknown>)[sortColumn];

      if (aVal === null || aVal === undefined) aVal = '';
      if (bVal === null || bVal === undefined) bVal = '';

      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDirection === 'asc'
          ? (aVal as string).localeCompare(bVal as string)
          : (bVal as string).localeCompare(aVal as string);
      }

      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return sortDirection === 'asc'
          ? (aVal as number) - (bVal as number)
          : (bVal as number) - (aVal as number);
      }

      return 0;
    });
  };

  const displayedSongs = sortByColumnFunc(filteredSongs);

  const displayedUids = displayedSongs.map(song => song.uid);
  const allDisplayedSelected = songSelection.allDisplayedSelected(displayedUids);
  const someDisplayedSelected = songSelection.someDisplayedSelected(displayedUids);

  const SortHeader = ({ column, label, align = 'left' }: { column: string; label: string; align?: 'left' | 'right' }) => (
    <th
      className={cn('p-inside-sm border-b border-border cursor-pointer hover:bg-surface-hover whitespace-nowrap', align === 'right' ? 'text-right pr-inside-lg' : 'text-left')}
      onClick={() => handleSort(column)}
      // The sorted column says so to assistive tech; its chevron is only the picture of it.
      aria-sort={sortColumn === column ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <div className={cn('flex items-center gap-between-xs', align === 'right' && 'justify-end')}>
        {label}
        {sortColumn === column && <Chevron direction={sortDirection === 'asc' ? 'up' : 'down'} className="h-3.5 w-3.5" />}
      </div>
    </th>
  );

  const availableTechniqueFilters = instrumentFilter ? instrumentTechniquesMap[instrumentFilter] || [] : [];
  const tuningFilterOptions = tuningFilterOptionsFor(instrumentFilter);
  const showTuningFilters = isRealInstrument(instrumentFilter) && instrumentFilter !== 'Drums';

  // #250: shown inside the page's own column — the song page's with its other notices, the
  // list's under the search, like the partial-load notice.
  const noDurationSongNotice = noDurationNotice?.kind === 'song' && (
    <Notice
      tone="warning"
      label="Song without a duration"
      className="mb-between-lg"
      onDismiss={() => setNoDurationNotice(null)}
      action={
        <button type="button" className="btn-secondary" onClick={() => setRevealDurationRequest(n => n + 1)}>
          Add a duration
        </button>
      }
    >
      No duration for this song: the session entry has no minutes.
    </Notice>
  );
  const noDurationListNotice = noDurationNotice?.kind === 'list' && (
    <Notice
      tone="warning"
      label="Songs without a duration"
      className="mt-between-lg"
      bodyClassName="space-y-between-xs"
      onDismiss={() => setNoDurationNotice(null)}
    >
      <p>
        {`No duration for ${plural(noDurationNotice.songs.length, 'this song', 'these songs')}: ${
          plural(noDurationNotice.songs.length, 'its session entry has', 'their session entries have')} no minutes.`}
      </p>
      <ul className="list-disc pl-inside-lg">
        {noDurationNotice.songs.map(song => (
          <li key={song.uid}>
            <Link to={`/songs/${song.uid}`} className="underline">
              <SongInline song={song} />
            </Link>
          </li>
        ))}
      </ul>
    </Notice>
  );

  // The selection, counted for the delete dialog: "3 songs", "1 song" (#353).
  const selectedCount = `${selectedSongs.size} ${plural(selectedSongs.size, 'song')}`;

  // The selection bar (#351), placed by SongsList after the list: one line stuck at the bottom of
  // the list's column. #224: no bulk action on songs that didn't load (a selection kept from a
  // visit). Mark as played is the one blue button, and only with a real instrument (#98: a play
  // with no instrument feeds no session); Delete selected lives in the Actions menu.
  const selectionBar = (
    <BulkActionBar
      count={loadFailed ? 0 : selectedSongs.size}
      noun="song"
      onClear={songSelection.clear}
      busy={loading}
      secondary={[
        // Most important first: the last one leaves for the Actions menu first (#362).
        {
          key: 'playlist',
          label: 'Add to playlist',
          open: bulkPlaylistOpen,
          onSelect: () => setBulkPlaylistWindow(true),
          disabled: loading,
          // #360: from the Actions menu (an anchor given), the menu opens the window: no button.
          render: anchor => (
            <BulkAddToPlaylist
              buttonless={anchor !== undefined}
              open={bulkPlaylistOpen}
              songCount={selectedSongs.size}
              onOpenChange={setBulkPlaylistWindow}
              playlists={playlists}
              playlistsLoadStatus={playlistsLoadStatus}
              onRetryPlaylists={() => { void loadPlaylists(); }}
              disabled={loading}
              onAdd={handleApplySelectedToPlaylists}
              onCreate={handleCreatePlaylistForSelection}
            />
          ),
        },
        {
          key: 'instrument',
          label: 'Set instrument',
          open: bulkInstrumentOpen,
          onSelect: () => setBulkInstrumentPanel(true),
          disabled: loading,
          render: anchor => (
            <BulkSetInstrument
              anchor={anchor}
              open={bulkInstrumentOpen}
              onOpenChange={setBulkInstrumentPanel}
              selectedSongUids={Array.from(selectedSongs)}
              disabled={loading}
              onAdded={handleInstrumentAdded}
              onFailed={error => toast.error(error instanceof SongsGoneError
                ? "Couldn't set the instrument: some selected songs no longer exist. Reload the songlist."
                : "Couldn't set the instrument. The songs are still selected.")}
            />
          ),
        },
      ]}
      primary={isRealInstrument(instrumentFilter) ? (
        <MarkSelectedPlayedButton instrument={instrumentFilter} onMark={handleMarkSelectedAsPlayedNow} disabled={loading} />
      ) : undefined}
      destructive={{ label: 'Delete selected', onSelect: () => { void handleDeleteSelected(); }, disabled: loading }}
    />
  );

  return (
    <div className="min-h-screen text-text">
      <ConfirmDialog
        isOpen={deleteDialogOpen}
        title={deleteMode === 'single' ? 'Delete song' : `Delete ${selectedCount}`}
        message={deleteMode === 'single' ? 'Are you sure you want to delete this song?' : `Are you sure you want to delete ${selectedCount}?`}
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        errorMessage={deleteMode === 'single'
          ? "Couldn't delete the song."
          : "Couldn't delete every song. The ones left are still selected."}
        onConfirm={async () => {
          if (deleteMode === 'single' && deleteUid) {
            await handleConfirmDelete(deleteUid);
          } else if (deleteMode === 'multiple') {
            await handleConfirmDeleteSelected();
          }
        }}
        onCancel={() => {
          setDeleteDialogOpen(false);
          setDeleteMode(null);
          setDeleteUid(null);
        }}
      />

      {/* Story 17.2: leaving a valued song whose title was emptied. Delete removes
          it; Continue editing keeps you on the form (re-checked on the next exit). */}
      <ConfirmDialog
        isOpen={emptyTitleDialogOpen}
        title="This song has no title"
        message="Your song has no title anymore. Delete it, or continue editing to give it one?"
        confirmText="Delete"
        cancelText="Continue editing"
        isDangerous
        errorMessage="Couldn't delete the song."
        onConfirm={async () => {
          await deleteEditingSong(); // a failure keeps the window open with its error (#352)
          setEmptyTitleDialogOpen(false);
          if (blocker.state === 'blocked') blocker.proceed(); // let the navigation through
        }}
        onCancel={() => {
          setEmptyTitleDialogOpen(false);
          if (blocker.state === 'blocked') blocker.reset(); // stay on the form; re-checked next exit
        }}
      />


      {page === 'form' && notFound ? (
        // Story 18.2: deep-link to an unknown/foreign song uid → scoped 404 (story 7.5).
        <Page width="content" title="Song not found">
          <p className="mb-between-xl text-text-muted">This song doesn't exist, or it isn't in your songlist.</p>
          <button type="button" className="btn-secondary" onClick={() => navigate('/songs')}>
            <span aria-hidden="true">←</span> Back to songlist
          </button>
        </Page>
      ) : page === 'list' && songs.length === 0 && !loading && !loadFailed ? (
        // Story 19.4 (DL-13): a genuinely empty songlist points to the Catalog. Only
        // when loaded with no error (degrades to the normal list/error UI otherwise).
        <Page width="content" className="text-center">
          <PageTitle className="mb-between-sm">Your songlist is empty</PageTitle>
          <p className="mb-between-xl text-text-muted">Browse the Catalog to fill it in seconds.</p>
          <button type="button" className="btn-primary" onClick={() => navigate('/catalog')}>Browse the Catalog</button>
          <p className="mt-between-lg text-sm text-text-subtle">
            or{' '}
            <button type="button" className="btn-link" onClick={() => navigate('/songs/new')}>add a song manually</button>
          </p>
          {/* Story 20.4: preview a few Collections (self-contained, degrades to nothing). */}
          <EmptySonglistCollections />
        </Page>
      ) : page === 'list' ? (
        <SongsList
          songs={songs}
          filteredSongs={filteredSongs}
          displayedSongs={displayedSongs}
          loading={loading}
          songsLoaded={songsLoaded}
          loadFailed={loadFailed}
          onRetryLoad={() => { void loadSongs(); }}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          // #191: the added song joins the list (it matches the search, so it replaces the
          // suggestions); the page's toast announces it, since the block unmounts with it.
          onAddedFromCatalog={song => { setSongs(prev => withSongIfAbsent(prev, song)); toast.success(`"${songLabel(song)}" added to your songlist.`); }}
          instrumentFilter={instrumentFilter}
          setInstrumentFilter={setInstrumentFilter}
          myInstrumentFilter={myInstrumentFilter}
          setMyInstrumentFilter={setMyInstrumentFilter}
          instrumentDifficultyFilter={instrumentDifficultyFilter}
          setInstrumentDifficultyFilter={setInstrumentDifficultyFilter}
          capoFilter={capoFilter}
          setCapoFilter={setCapoFilter}
          tuningFilter={tuningFilter}
          setTuningFilter={setTuningFilter}
          technicianFilters={techniqueFilters}
          toggleTechniqueFilter={toggleTechniqueFilter}
          clearTechniqueFilters={clearTechniqueFilters}
          techniqueMatchMode={techniqueMatchMode}
          setTechniqueMatchMode={setTechniqueMatchMode}
          genreFilters={genreFilters}
          toggleGenreFilter={toggleGenreFilter}
          clearGenreFilters={clearGenreFilters}
          genreMatchMode={genreMatchMode}
          setGenreMatchMode={setGenreMatchMode}
          keyFilter={keyFilter}
          setKeyFilter={setKeyFilter}
          bpmMinFilter={bpmMinFilter}
          setBpmMinFilter={setBpmMinFilter}
          bpmMaxFilter={bpmMaxFilter}
          setBpmMaxFilter={setBpmMaxFilter}
          pitchStandardMinFilter={pitchStandardMinFilter}
          setPitchStandardMinFilter={setPitchStandardMinFilter}
          pitchStandardMaxFilter={pitchStandardMaxFilter}
          setPitchStandardMaxFilter={setPitchStandardMaxFilter}
          playlistFilter={playlistFilter}
          setPlaylistFilter={setPlaylistFilter}
          selectedSongs={selectedSongs}
          sidebarExpanded={sidebarExpanded}
          setSidebarExpanded={setSidebarExpanded}
          filtersAccordionOpen={filtersAccordionOpen}
          setFiltersAccordionOpen={setFiltersAccordionOpen}
          playlistAccordionOpen={playlistAccordionOpen}
          setPlaylistAccordionOpen={setPlaylistAccordionOpen}
          tuningAccordionOpen={tuningAccordionOpen}
          setTuningAccordionOpen={setTuningAccordionOpen}
          difficultyAccordionOpen={difficultyAccordionOpen}
          setDifficultyAccordionOpen={setDifficultyAccordionOpen}
          capoAccordionOpen={capoAccordionOpen}
          setCapoAccordionOpen={setCapoAccordionOpen}
          techniqueAccordionOpen={techniqueAccordionOpen}
          setTechniqueAccordionOpen={setTechniqueAccordionOpen}
          genreAccordionOpen={genreAccordionOpen}
          setGenreAccordionOpen={setGenreAccordionOpen}
          keyAccordionOpen={keyAccordionOpen}
          setKeyAccordionOpen={setKeyAccordionOpen}
          bpmAccordionOpen={bpmAccordionOpen}
          setBpmAccordionOpen={setBpmAccordionOpen}
          pitchAccordionOpen={pitchAccordionOpen}
          setPitchAccordionOpen={setPitchAccordionOpen}
          timeSignatureAccordionOpen={timeSignatureAccordionOpen}
          setTimeSignatureAccordionOpen={setTimeSignatureAccordionOpen}
          modeAccordionOpen={modeAccordionOpen}
          setModeAccordionOpen={setModeAccordionOpen}
          timeSignatureFilter={timeSignatureFilter}
          setTimeSignatureFilter={setTimeSignatureFilter}
          modeFilter={modeFilter}
          setModeFilter={setModeFilter}
          languageFilters={languageFilters}
          toggleLanguageFilter={toggleLanguageFilter}
          clearLanguageFilters={clearLanguageFilters}
          languageMatchMode={languageMatchMode}
          setLanguageMatchMode={setLanguageMatchMode}
          languageAccordionOpen={languageAccordionOpen}
          setLanguageAccordionOpen={setLanguageAccordionOpen}
          languageFilterOptions={languageFilterOptions}
          playlists={playlists}
          playlistsLoadStatus={playlistsLoadStatus}
          onRetryPlaylists={() => { void loadPlaylists(); }}
          selectionBar={selectionBar}
          myInstruments={myInstruments}
          instrumentTypeOptions={instrumentTypeOptions}
          tuningFilterOptions={tuningFilterOptions}
          genreOptions={availableGenres}
          availableTechniqueFilters={availableTechniqueFilters}
          allDisplayedSelected={allDisplayedSelected}
          someDisplayedSelected={someDisplayedSelected}
          activeFilterCount={activeFilterCount}
          activeFilterChips={activeFilterChips}
          onRemoveFilterChip={removeFilterChip}
          mobileFiltersOpen={mobileFiltersOpen}
          setMobileFiltersOpen={setMobileFiltersOpen}
          showTuningFilters={showTuningFilters}
          toggleSelectSong={toggleSelectSong}
          toggleSelectAll={toggleSelectAll}
          clearAllFilters={clearAllFilters}
          filterSections={filterSections.shown}
          filterSectionsLayout={{
            onRemove: removeFilterSection,
            onAdd: filterSections.add,
            onReset: filterSections.reset,
            onMove: filterSections.move,
            saveFailed: filterSections.saveFailed,
            onRetrySave: filterSections.retrySave,
          }}
          onEdit={(song) => openSongForEdit(song)}
          // Story 18.2: "Add a song" navigates to /songs/new; the build-form effect
          // arms a clean blank add-mode session.
          onAddNew={() => navigate('/songs/new')}
          // #192: from an empty search — the title is prefilled, nothing created until a change.
          onAddNewWithTitle={title => navigate('/songs/new', { state: { prefillTitle: title } })}
          getLastPlayedForSong={getLastPlayedForSong}
          unknownPlays={unknownPlays}
          partialLoadNotice={<>{partialLoadNotice({ plays: unknownPlays.size > 0 })}{noDurationListNotice}</>}
          formatLastPlayed={formatLastPlayed}
          SortHeader={SortHeader}
        />
      ) : (
        <Page
          width="content"
          title={editingUid ? 'Edit song' : 'Add song'}
          back={{ label: 'Songlist', onClick: () => { void backToList(); } }}
          // The save status sits on the right of the title (#285: the sticky bar is gone), then
          // the song's one "Mark as played" (#327), on a saved song only.
          actions={(editingUid || saveStatus !== 'idle') && (<>
            <span className="text-xs font-medium" role="status" aria-live="polite">
              {saveStatus === 'saving' && (
                <span className="inline-flex items-center gap-between-sm text-text-subtle">
                  <span className="w-1.5 h-1.5 rounded-full bg-current motion-safe:animate-pulse" aria-hidden="true" />
                  Saving…
                </span>
              )}
              {saveStatus === 'saved' && (
                // key on the time so the fade-in replays on every save (a visible "blip").
                <span key={lastSavedAt ?? 'saved'} className="inline-flex items-center gap-between-xs text-text-subtle motion-safe:animate-fade-in">
                  Saved ✓{lastSavedAt ? ` · ${lastSavedAt}` : ''}
                </span>
              )}
              {saveStatus === 'error' && (
                <span className="text-danger">⚠️ Not saved — retrying</span>
              )}
              {saveStatus === 'conflict' && (
                <span className="text-warning">⚠️ Not saved — already exists</span>
              )}
            </span>
            {editingUid && (
              <MarkAsPlayedButton
                instruments={instrumentsOf(form)}
                lastPlayed={instrument => lastPlayedFor(instrument, editingSongPlays, unknownPlays.has(editingUid), formatLastPlayed)}
                onMark={handleMarkAsPlayedNow}
                disabled={loading}
              />
            )}
          </>)}
        >
          <Card padding="lg">
          {/* #242: the song's Last played and My instrument pickers depend on them too. */}
          {noDurationSongNotice}
          {partialLoadNotice({ plays: !!editingUid && unknownPlays.has(editingUid), className: 'mb-between-lg' })}
          {editingUid && cameFromDuplicate && (
            <Notice tone="info" announce="none" className="mb-between-lg">
              If you couldn't find this song in your songlist, remember to reset your filters.
            </Notice>
          )}
          {/* Story 21.2: Catalog provenance + drift/Refresh (self-contained; renders nothing
              if this song isn't a Catalog copy). onRefreshed re-seeds the open form. */}
          {editingUid && <CatalogSourceBanner key={editingUid} songUid={editingUid} beforeRefresh={flushBeforeRefresh} onRefreshed={s => buildFormFromSong(s, false)} />}
          <SongForm
            revealDurationRequest={revealDurationRequest}
            mode={editingUid ? 'edit' : 'add'}
            form={form}
            loading={loading}
            onChange={handleChange}
            onSetDurationSeconds={setDurationSeconds}
            onChangeInstruments={setFormInstruments}
            onSetMyInstrumentUid={setFormMyInstrumentUid}
            onSetTechniques={setFormTechniques}
            onToggleGenre={toggleFormGenre}
            onToggleLanguage={toggleFormLanguage}
            onSetInstrumentDifficulty={setInstrumentDifficulty}
            onSetInstrumentTuning={setInstrumentTuning}
            onToggleTechnique={toggleFormTechnique}
            onSetInstrumentLinksForInstrument={setInstrumentLinksForInstrument}
            onSetStreamingLinks={setStreamingLinks}
            onSetCatalogSuggestion={(catalogSuggestion) => setForm(prev => ({ ...prev, catalogSuggestion }))}
            onSubmit={handleSubmit}
            duplicate={liveDuplicate}
            onEditDuplicate={liveDuplicate ? () => openSongForEdit(liveDuplicate, editingUid === null) : undefined}
            onDelete={editingUid ? () => handleDelete(editingUid) : undefined}
            songPlays={editingUid ? editingSongPlays : undefined}
            playsUnknown={!!editingUid && unknownPlays.has(editingUid)}
            formatLastPlayed={formatLastPlayed}
            myInstruments={myInstruments.map(i => ({
              uid: i.uid,
              name: i.name,
              type: i.type,
            }))}
            suggestedAlbums={suggestedAlbums}
            suggestedArtists={suggestedArtists}
            metadataLoading={metadataLoading}
            metadataSource={metadataSource}
            onAutoFillMetadata={handleLookupMetadata}
            playlistSlot={editingUid ? (
              <div className="mt-between-xl space-y-between-md">
                <SectionTitle size="sm">Add to playlists</SectionTitle>
                {/* Story 10.2: the combobox always renders (even with no playlists yet)
                    so a new playlist can be created on the fly by typing a name. */}
                <div>
                    <Combobox
                      aria-label="Add to playlists"
                      placeholder="Search, select or create a playlist"
                      value={playlistSearchQuery}
                      onValueChange={setPlaylistSearchQuery}
                      options={playlistPickerOptions}
                      onPick={option => {
                        if (option.create) {
                          void handleCreatePlaylist(rawCreatePlaylistText);
                        } else {
                          handleTogglePlaylist(option.value);
                          setPlaylistSearchQuery('');
                        }
                      }}
                      openOnFocus
                      // Reached only when what matches is already selected (those are hidden from
                      // the list): a name matching nothing offers Create instead.
                      emptyMessage={<>
                        <PlaylistsLoadMessage status={playlistsLoadStatus} onRetry={() => { void loadPlaylists(); }} />
                        {playlistsLoadStatus === 'loaded' && (playlists.length === 0 ? 'Type a name to create your first playlist' : 'Already selected')}
                      </>}
                    />
                    {(selectedPlaylistUids.size > 0 || savingPlaylistUids.size > 0) && (
                      <div className="mt-between-sm flex flex-wrap gap-between-sm">
                        {playlists.filter(p => selectedPlaylistUids.has(p.uid) || savingPlaylistUids.has(p.uid)).map(playlist => {
                          const removing = !selectedPlaylistUids.has(playlist.uid);
                          return (
                          <RemovableChip
                            key={playlist.uid}
                            label={playlist.name}
                            onRemove={() => handleTogglePlaylist(playlist.uid)}
                            dimmed={removing}
                            ariaLabel={removing ? `${playlist.name}, being removed — click to keep` : undefined}
                            busy={slowPlaylistUids.has(playlist.uid)}
                          />
                          );
                        })}
                      </div>
                    )}
                  </div>
              </div>
            ) : undefined}
          />
          </Card>
        </Page>
      )}
    </div>
  );
}

export default Songs;

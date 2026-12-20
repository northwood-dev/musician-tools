import { useEffect, useMemo, useRef, useState } from 'react';
import { useArtistAliases } from '../hooks/useArtistAliases';
import type { ArtistAlias } from '../services/artistAliasService';
import { songSearchMatcher, textSearchMatcher } from '../utils/songSearch';
import { Combobox, type ComboboxOption } from '../components/Combobox';
import { practiceSessionService, SessionMergeRequiredError, type SessionWriteResult, type CreatePracticeSessionDTO, type CreateSessionItemDTO, type UpdateSessionItemDTO, type UpdatePracticeSessionDTO, type PracticeSession } from '../services/practiceSessionService';
import { SessionDayGroup } from '../components/SessionHistoryCard';
import { toLiveNames } from '../utils/liveNames';
import { groupSessionsByDay } from '../utils/sessionDays';
import { songService, type Song } from '../services/songService';
import { topicService, TopicConflictError, type Topic } from '../services/topicService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { instrumentTypeOptions } from '../constants/instrumentTypes';
import { digitsOnly } from '../utils/digitsOnly';
import { secondsToWholeMinutes } from '../utils/duration';
import { FormError } from '../components/FormError';
import { LiveNotice } from '../components/LiveNotice';
import { LoadFailed } from '../components/LoadFailed';
import { useToast } from '../contexts/ToastContext';
import { Page } from '../components/Page';
import { songLabel } from '../utils/songLabel';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { Select } from '../components/Select';
import { SectionTitle } from '../components/Section';
import { cn } from '../utils/cn';
import { CloseButton } from '../components/CloseButton';

type EntryDraft = {
  key: number;
  uid?: string; // present when editing an existing entry (diff-by-uid)
  label?: string; // FR4 snapshot, kept for orphan entries (refs deleted)
  ref: string; // '' | 'song:<uid>' | 'topic:<uid>'
  minutes: string;
};

// Accent-insensitive folding for the instant search: a French songlist must
// match "etude" against "Étude" (NFD strips combining diacritics)
function foldForSearch(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// #395: entries are added from ONE search under them, "Add a song or topic…" (the gesture of the
// song form's playlist picker): type to filter, pick from the grouped suggestions; the pick
// becomes an entry card and the search empties, the cursor staying in it for the next one.
// What is already in the session is not offered again.
const ENTRY_SEARCH_ID = 'session-entry-search';

function EntrySearch({
  songs,
  artistAliases,
  topics,
  recentRefs,
  excludedRefs,
  loading,
  onPick,
  onCreate,
}: {
  songs: Song[];
  artistAliases: ArtistAlias[];
  topics: Topic[];
  recentRefs: { ref: string; label: string }[];
  excludedRefs: ReadonlySet<string>;
  loading: boolean;
  onPick: (ref: string) => void;
  onCreate: (rawText: string) => void; // story 8.2: create a topic on the fly
}) {
  const [search, setSearch] = useState('');

  const query = foldForSearch(search.trim());
  // #84: songs are found as in the Songlist.
  const matchesSong = songSearchMatcher(search, artistAliases);
  // Topics follow the same rule, applied to their name.
  const matchesTopicName = textSearchMatcher(search);
  // A recent ref is always a song or topic still loaded (deleted ones are left out), so it follows
  // the same rule as its group.
  const matchesRecent = (recent: { ref: string; label: string }) => {
    const song = recent.ref.startsWith('song:') ? songs.find(s => `song:${s.uid}` === recent.ref) : undefined;
    return song ? matchesSong(song) : matchesTopicName(recent.label);
  };
  const offered = (ref: string) => !excludedRefs.has(ref);

  // Story 8.2: `topics` arrives already pinned (system "Free practice" first,
  // user topics keep their order) — sorted once in the parent.

  // Story 8.2: when searching a non-empty text that no existing topic matches
  // exactly (accent/case-insensitive), offer to create it as a new topic.
  const rawCreateText = search.trim();
  const hasExactTopic = topics.some(t => foldForSearch(t.name) === query);
  const showCreate = rawCreateText !== '' && !hasExactTopic;

  // In display order (Recent first), each option under its group's title (#313). The same ref
  // can show in both Recent and Songs. The Create option comes last, in its own group.
  const options: ComboboxOption[] = [
    ...recentRefs.filter(r => offered(r.ref) && matchesRecent(r)).map(r => ({ value: r.ref, label: r.label, group: 'Recent' })),
    ...songs.filter(s => offered(`song:${s.uid}`) && matchesSong(s)).map(s => ({ value: `song:${s.uid}`, label: songLabel(s), group: 'Songs' })),
    ...topics.filter(t => offered(`topic:${t.uid}`) && matchesTopicName(t.name)).map(t => ({ value: `topic:${t.uid}`, label: t.name, group: 'Topics' })),
    ...(showCreate ? [{ value: `create:${rawCreateText}`, label: `Create topic "${rawCreateText}"`, group: 'Create', create: true }] : []),
  ];

  const pick = (option: ComboboxOption) => {
    // Story 8.2: the Create sentinel routes to the parent's create handler
    // instead of adding an existing ref.
    if (option.value.startsWith('create:')) {
      onCreate(option.value.slice('create:'.length));
    } else {
      onPick(option.value);
    }
    setSearch('');
    // The cursor stays in the search for the next entry, wherever the pick came from (a click
    // can leave focus on the option, which then disappears).
    document.getElementById(ENTRY_SEARCH_ID)?.focus();
  };

  // The + at its left says the field ADDS, where a magnifier would say it filters.
  return (
    <div className="relative">
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-inside-md flex items-center text-accent-text">+</span>
      <Combobox
        id={ENTRY_SEARCH_ID}
        aria-label="Add a song or topic"
        listLabel="Songs and topics"
        placeholder="Add a song or topic…"
        value={search}
        onValueChange={setSearch}
        options={options}
        onPick={pick}
        openOnFocus
        className="text-sm pl-inside-xl"
        disabled={loading}
      />
    </div>
  );
}

// Anti-chronological: FR19 client-local date first (a retroactive session
// belongs at its real day), createdAt breaks same-day ties, uid makes the
// order fully deterministic. A session missing createdAt (fresh local insert)
// counts as the newest of its day, matching the server's eventual order.
const NEWEST = '9999-12-31T23:59:59.999Z';
function sortSessions(list: PracticeSession[]): PracticeSession[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const aCreated = a.createdAt ?? NEWEST;
    const bCreated = b.createdAt ?? NEWEST;
    if (aCreated !== bCreated) return aCreated < bCreated ? 1 : -1;
    return a.uid < b.uid ? 1 : a.uid > b.uid ? -1 : 0;
  });
}

// The session day is the device's LOCAL date (FR19) — toISOString() would give
// the UTC date, which is yesterday around midnight in timezones ahead of UTC.
function todayLocalDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function MySessionsPage() {
  const [date, setDate] = useState(todayLocalDate());
  const [instrumentType, setInstrumentType] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  // #377: the New session form's own errors show in its card, above its button (#352).
  const [formError, setFormError] = useState<string | null>(null);
  // Bumped on each press, so a repeated identical validation error is announced again.
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const toast = useToast();
  const [entries, setEntries] = useState<EntryDraft[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const artistAliases = useArtistAliases();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [sessions, setSessions] = useState<PracticeSession[] | null>(null);
  const [sessionsFailed, setSessionsFailed] = useState(false);
  const [songsAndTopicsFailed, setSongsAndTopicsFailed] = useState(false);
  const [editingSessionUid, setEditingSessionUid] = useState<string | null>(null);
  // #5: an edit moving the session onto an existing day/instrument, held until
  // the user confirms the merge
  const [pendingMerge, setPendingMerge] = useState<{ payload: UpdatePracticeSessionDTO; message: string } | null>(null);
  const [editingSessionLabel, setEditingSessionLabel] = useState('');
  const [deleteSessionUid, setDeleteSessionUid] = useState<string | null>(null);
  // True as soon as the user interacts with the instrument field (or enters
  // edit mode): the FR12 prefill must never fire after that, even if the
  // sessions response lands late
  const instrumentTouchedRef = useRef(false);
  const entryKeyRef = useRef(0);
  // Deep-link ?edit=<uid> from the heatmap day detail (3.2): applied once the
  // sessions list has loaded
  const pendingEditUidRef = useRef<string | null>(null);
  const submitInFlightRef = useRef(false);

  const today = todayLocalDate();

  // Heatmap deep-links (3.2). Read from window.location instead of
  // react-router's useSearchParams: the hook would require a <Router>
  // ancestor in every test rendering this page bare. ?edit wins over ?date;
  // the URL is cleaned once consumed so a re-render never re-triggers.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editParam = params.get('edit');
    const dateParam = params.get('date');
    if (editParam) {
      pendingEditUidRef.current = editParam;
    } else if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      && dateParam >= '1900-01-01' && dateParam <= todayLocalDate()) {
      // Round-trip through a LOCAL Date to reject non-calendar dates like
      // 2026-02-31 (never new Date('string') — FR19 read-side trap)
      const [y, m, d] = dateParam.split('-').map(Number);
      const probe = new Date(y, m - 1, d, 12);
      probe.setFullYear(y);
      const roundTrip = `${probe.getFullYear()}-${String(probe.getMonth() + 1).padStart(2, '0')}-${String(probe.getDate()).padStart(2, '0')}`;
      if (roundTrip === dateParam) {
        setDate(dateParam);
      }
    }
    if (params.has('edit') || params.has('date')) {
      // Remove ONLY the consumed params — other query params and the hash
      // belong to someone else
      params.delete('edit');
      params.delete('date');
      const rest = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    }
  }, []);

  // #223: two loads, each with its own Retry. Songs and topics feed the form's menus: a failure
  // is said above the form (the menus may be incomplete) and Retry reloads only them, keeping what
  // was typed. The history says so in place (LoadFailed) and Retry reloads only the sessions.
  // Neither uses the page banner — that one is for failed saves.
  const loadSongsAndTopics = async () => {
    setSongsAndTopicsFailed(false);
    // allSettled: a failing songlist or topics load must not discard the
    // other — the form stays usable (possibly with a partial picker)
    const [songsResult, topicsResult] = await Promise.allSettled([
      songService.getAllSongs(),
      topicService.getAll(),
    ]);
    if (songsResult.status === 'fulfilled') setSongs(songsResult.value ?? []);
    if (topicsResult.status === 'fulfilled') setTopics(topicsResult.value ?? []);
    if (songsResult.status === 'rejected' || topicsResult.status === 'rejected') setSongsAndTopicsFailed(true);
  };

  const loadSessions = async () => {
    setSessionsFailed(false);
    let fetched: PracticeSession[];
    try {
      fetched = (await practiceSessionService.getAll()) ?? [];
    } catch {
      setSessionsFailed(true);
      // The deep-linked edit intent cannot survive a failed list load (and
      // the URL is already cleaned): drop it instead of firing later
      pendingEditUidRef.current = null;
      return;
    }
    // Merge instead of overwrite: a session logged while this request was
    // in flight must not vanish when the (stale) response lands
    setSessions(prev => {
      if (prev === null) return sortSessions(fetched);
      const fetchedUids = new Set(fetched.map(s => s.uid));
      return sortSessions([...prev.filter(s => !fetchedUids.has(s.uid)), ...fetched]);
    });
    // FR12 one-shot prefill: the instrument of the most recently LOGGED
    // session (max createdAt — not the top of the date sort, which a
    // retroactive session could occupy; missing createdAt counts as
    // newest, consistent with sortSessions). Guarded by the touched ref
    // AND a functional update so a user interaction always wins, and only
    // applied if the value is actually offered by the select (a legacy
    // free-string instrument would submit invisibly otherwise).
    const mostRecent = fetched.reduce<PracticeSession | null>((best, s) => {
      return !best || (s.createdAt ?? NEWEST) > (best.createdAt ?? NEWEST) ? s : best;
    }, null);
    if (mostRecent
      && !instrumentTouchedRef.current
      && instrumentTypeOptions.includes(mostRecent.instrumentType)) {
      setInstrumentType(prev => (prev === '' ? mostRecent.instrumentType : prev));
    }
    // Apply a pending ?edit deep-link now that the sessions are known;
    // an unknown uid is silently ignored, and a submit already in flight
    // (user started typing/logging while the list loaded) wins over the
    // late-arriving deep-link
    if (pendingEditUidRef.current) {
      const target = fetched.find(s => s.uid === pendingEditUidRef.current);
      pendingEditUidRef.current = null;
      if (target && !submitInFlightRef.current) startEditSession(target);
    }
  };

  useEffect(() => {
    loadSongsAndTopics();
    loadSessions();
    // Mount only; the Retry buttons call them again. The loaders are left out of the deps on
    // purpose: they are plain functions rebuilt every render (loadSessions reaches
    // startEditSession, itself rebuilt every render), so listing them would reload on every
    // render. They only read refs and call state setters, so the mount-time copies stay correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // FR13 (Epic 8): a session's total is ALWAYS the sum of its entries' minutes —
  // there is no editable duration anymore. This read-only sum is shown next to
  // the entries and recomputed live as they change. An entry without minutes
  // counts as 0.
  const enteredMinutesSum = entries.reduce<number>((sum, e) => sum + (e.minutes === '' ? 0 : Number(e.minutes)), 0);
  // #5: logging for a day and instrument that already have a session adds to
  // it (server-side merge); the form announces it. The history holds every
  // session (no pagination), so the local list is enough to know.
  const existingSessionForPick = !editingSessionUid && instrumentType
    ? (sessions ?? []).find(s => s.date === date && s.instrumentType === instrumentType)
    : undefined;

  // Story 8.2: pin the system "Free practice" topic to the top of the picker's
  // Topics group, keeping the user's own topics in their existing order. Sorted
  // once here (stable, system-first) for the entry search.
  const pinnedTopics = useMemo(
    () => [...topics].sort((a, b) => Number(b.isSystem ?? false) - Number(a.isSystem ?? false)),
    [topics],
  );

  // FR12: refs recently logged, first occurrence over the anti-chronological
  // session list, deduplicated, capped at 5. Deleted refs (absent from the
  // loaded songlist/topics) are excluded — they cannot be referenced again. Labels
  // come from the CURRENT songlist/topics (a renamed song shows its new title).
  const recentRefs = useMemo(() => {
    if (!sessions) return [];
    const labelByRef = new Map<string, string>();
    songs.forEach(song => labelByRef.set(`song:${song.uid}`, songLabel(song)));
    topics.forEach(topic => labelByRef.set(`topic:${topic.uid}`, topic.name));
    // "Recently logged" = creation order, NOT the date-sorted display list: a
    // retroactive session logged a minute ago sits low in the date sort but
    // its items are exactly what the user wants at hand (same rationale as
    // the instrument prefill)
    const byCreation = [...sessions].sort((a, b) => {
      const aCreated = a.createdAt ?? NEWEST;
      const bCreated = b.createdAt ?? NEWEST;
      return aCreated < bCreated ? 1 : aCreated > bCreated ? -1 : 0;
    });
    const seen = new Set<string>();
    const result: { ref: string; label: string }[] = [];
    for (const session of byCreation) {
      for (const item of session.items ?? []) {
        const ref = item.songUid ? `song:${item.songUid}` : item.topicUid ? `topic:${item.topicUid}` : '';
        if (!ref || seen.has(ref) || !labelByRef.has(ref)) continue;
        seen.add(ref);
        result.push({ ref, label: labelByRef.get(ref) as string });
        if (result.length >= 5) return result;
      }
    }
    return result;
  }, [sessions, songs, topics]);

  // Entries show the live names from the songlist and topics (#13, #16); the
  // item's snapshot label only stands for a deleted song or topic (orphan entry).
  const liveNames = useMemo(() => toLiveNames(songs, topics), [songs, topics]);

  // #395: a pick adds an entry. FR24 (extended): a song's minutes are pre-filled from its
  // duration; topics and songs without a duration start empty.
  const addEntry = (ref: string) => {
    entryKeyRef.current += 1;
    const song = ref.startsWith('song:') ? songs.find(s => s.uid === ref.slice('song:'.length)) : undefined;
    const minutes = secondsToWholeMinutes(song?.durationSeconds);
    setEntries(prev => [...prev, { key: entryKeyRef.current, ref, minutes: minutes !== null ? String(minutes) : '' }]);
  };

  // The name an entry card shows: the live song (artist before title) or topic name, the FR4
  // snapshot standing in for a deleted one (orphan entry).
  const entryLabel = (entry: EntryDraft): string => {
    if (entry.ref.startsWith('song:')) {
      const song = songs.find(s => `song:${s.uid}` === entry.ref);
      if (song) return songLabel(song);
    } else if (entry.ref.startsWith('topic:')) {
      const topic = topics.find(t => `topic:${t.uid}` === entry.ref);
      if (topic) return topic.name;
    }
    return entry.label ?? '';
  };
  const entryRefs = useMemo(() => new Set(entries.map(e => e.ref).filter(Boolean)), [entries]);

  const updateEntry = (key: number, patch: Partial<EntryDraft>) => {
    setEntries(prev => prev.map(e => (e.key === key ? { ...e, ...patch } : e)));
  };

  const removeEntry = (key: number) => {
    setEntries(prev => prev.filter(e => e.key !== key));
  };

  // Story 8.2 (FR26): create a topic from the entry search and add it as an
  // entry, without closing or submitting the session form. A 409 (the
  // topic already exists, case/accents aside) is not an error — we select the
  // existing one instead, reloading the topics if it isn't in state yet.
  const handleCreateTopic = async (rawText: string) => {
    const name = rawText.trim();
    if (!name) return;
    try {
      const created = await topicService.create({ name });
      setTopics(prev => [created, ...prev]);
      addEntry(`topic:${created.uid}`);
    } catch (err) {
      if (err instanceof TopicConflictError) {
        // A 409 (the topic already exists, case/accents aside) is not an error —
        // select the existing one. The server resolves the canonical topic for us
        // (its unaccent folding outruns the client's), so prefer that; only fall
        // back to a client fold-match if the server couldn't supply it.
        const existing = err.existingTopic
          ?? (await topicService.getAll().then(
                all => { setTopics(all); return all.find(t => foldForSearch(t.name) === foldForSearch(name)); },
                () => undefined
              ));
        if (existing) {
          setTopics(prev => prev.some(t => t.uid === existing.uid) ? prev : [existing, ...prev]);
          addEntry(`topic:${existing.uid}`);
        } else {
          toast.error(`Couldn't create the topic: "${name}" already exists.`);
        }
      } else {
        toast.error("Couldn't create the topic.");
      }
    }
  };

  const resetForm = () => {
    setEditingSessionUid(null);
    setEditingSessionLabel('');
    setDate(todayLocalDate());
    setInstrumentType('');
    setNote('');
    setEntries([]);
    setFormError(null);
  };

  const startEditSession = (session: PracticeSession) => {
    instrumentTouchedRef.current = true;
    setEditingSessionUid(session.uid);
    setEditingSessionLabel(session.date);
    setDate(session.date);
    setInstrumentType(session.instrumentType);
    setNote(session.note ?? '');
    setEntries((session.items ?? []).map(item => {
      entryKeyRef.current += 1;
      return {
        key: entryKeyRef.current,
        uid: item.uid,
        // The FR4 snapshot: the card shows it when the song or topic is not loaded
        // (deleted, or the songlist failed to load); otherwise the live name wins
        label: item.label,
        ref: item.songUid ? `song:${item.songUid}` : item.topicUid ? `topic:${item.topicUid}` : '',
        minutes: item.minutes != null ? String(item.minutes) : '',
      };
    }));
    setFormError(null);
    // Move focus into the form: without it a keyboard/screen-reader user gets
    // no perceivable cue that the top form switched to edit mode
    document.getElementById('session-date')?.focus();
  };

  // #377: the window stays open during the request (it blocks a second press itself) and
  // closes on success; a failure rejects, so it shows in the window (#352).
  const handleDeleteSession = async () => {
    if (!deleteSessionUid) return;
    const uid = deleteSessionUid;
    try {
      setLoading(true);
      await practiceSessionService.remove(uid);
      setDeleteSessionUid(null);
      setSessions(prev => (prev ?? []).filter(s => s.uid !== uid));
      if (editingSessionUid === uid) resetForm();
      toast.success('Session deleted.');
    } finally {
      setLoading(false);
    }
  };

  // After a successful edit. A merged edit (#5) returns the session it was
  // folded into: the edited one is gone, the target replaces its old copy.
  const finishUpdate = (updated: SessionWriteResult) => {
    setSessions(prev => sortSessions([
      updated,
      ...(prev ?? []).filter(s => s.uid !== editingSessionUid && s.uid !== updated.uid),
    ]));
    setSessionsFailed(false);
    resetForm();
    toast.success(updated.merged ? `Merged into your ${updated.instrumentType} session.` : 'Session updated.');
  };

  // #377: like Delete, the window stays open until the merge succeeds; a failure shows in it.
  const handleConfirmMerge = async () => {
    if (!pendingMerge || !editingSessionUid) return;
    const { payload } = pendingMerge;
    try {
      setLoading(true);
      const updated = await practiceSessionService.update(editingSessionUid, { ...payload, confirmMerge: true });
      setPendingMerge(null);
      finishUpdate(updated);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !instrumentType) return;
    setSubmitAttempt(n => n + 1);
    // Recompute "today" at submit time: the render-time value goes stale if
    // the page stays open across local midnight.
    const submitToday = todayLocalDate();
    if (date > submitToday) {
      setFormError("The date can't be in the future.");
      return;
    }
    try {
      setLoading(true);
      submitInFlightRef.current = true;
      setFormError(null);
      const decodeRef = (ref: string) => {
        const separator = ref.indexOf(':');
        const kind = ref.slice(0, separator);
        const uid = ref.slice(separator + 1);
        return kind === 'song' ? { songUid: uid } : { topicUid: uid };
      };

      // Epic 8 ("everything is an entry"): a session is never empty. When no
      // entry is filled, fall back to the system "Free practice" topic so the
      // logged time is always carried by a real entry instead of a blank
      // session. Degrades gracefully if the system topic isn't loaded.
      const freePracticeUid = topics.find(t => t.isSystem)?.uid;

      if (editingSessionUid) {
        const items: UpdateSessionItemDTO[] = entries.map(e => ({
          ...(e.uid ? { uid: e.uid } : {}),
          ...(e.ref !== '' ? decodeRef(e.ref) : {}),
          minutes: e.minutes === '' ? undefined : Number(e.minutes),
        }));
        if (items.length === 0 && freePracticeUid) {
          items.push({ topicUid: freePracticeUid });
        }
        // Epic 8: a session logged from the form always carries at least 1
        // minute — a timed practice with no minutes is meaningless here. If no
        // entry has minutes, floor it to 1 min on the first entry. (Mark as
        // Played can still create 0-min presence entries; that path is untouched.)
        if (items.length > 0 && items.every(it => it.minutes === undefined)) {
          items[0] = { ...items[0], minutes: 1 };
        }
        const payload: UpdatePracticeSessionDTO = {
          date,
          instrumentType,
          note: note.trim() || null,
          items,
        };
        let updated;
        try {
          updated = await practiceSessionService.update(editingSessionUid, payload);
        } catch (err) {
          // #5: the new day and instrument already have a session — ask first
          if (err instanceof SessionMergeRequiredError) {
            setPendingMerge({ payload, message: err.message });
            return;
          }
          throw err;
        }
        finishUpdate(updated);
      } else {
        const items: CreateSessionItemDTO[] = entries
          .filter(e => e.ref !== '')
          .map(e => ({
            ...decodeRef(e.ref),
            minutes: e.minutes === '' ? undefined : Number(e.minutes),
          }));
        const loggedAsFreePractice = items.length === 0 && !!freePracticeUid;
        if (loggedAsFreePractice) {
          items.push({ topicUid: freePracticeUid });
        }
        // Epic 8: a session logged from the form always carries at least 1
        // minute. If no entry has minutes, floor it to 1 min on the first entry.
        if (items.length > 0 && items.every(it => it.minutes === undefined)) {
          items[0] = { ...items[0], minutes: 1 };
        }
        const payload: CreatePracticeSessionDTO = {
          date,
          instrumentType,
          note: note.trim() || undefined,
          items: items.length > 0 ? items : undefined,
        };
        const created = await practiceSessionService.create(payload);
        // Local insert + re-sort: a retroactive session must land at its real
        // chronological place, not on top of the list. A previously failed
        // history load must not keep hiding sessions logged since. When the
        // entries joined an existing session (#5), it replaces its old copy.
        setSessions(prev => sortSessions([created, ...(prev ?? []).filter(s => s.uid !== created.uid)]));
        setSessionsFailed(false);
        setNote('');
        setEntries([]);
        // Tell the user we logged unstructured time, not silently — the entry
        // they didn't add is now visible as a Free practice entry.
        toast.success(created.merged
          ? `Added ${loggedAsFreePractice ? 'Free practice ' : ''}to your ${created.instrumentType} session.`
          : loggedAsFreePractice
            ? 'Logged as Free practice.'
            : 'Session logged.');
      }
    } catch (err) {
      const generic = editingSessionUid ? "Couldn't save the session. Try again." : "Couldn't log the session. Try again.";
      // A specific server message shows as is; a network failure (a TypeError: "Failed to fetch",
      // "Load failed") or the service's generic one gets ours.
      setFormError(err instanceof Error
        && !(err instanceof TypeError)
        && err.message !== 'Failed to create session'
        && err.message !== 'Failed to update session'
        ? err.message
        : generic);
    } finally {
      setLoading(false);
      submitInFlightRef.current = false;
    }
  };

  return (
    <div className="min-h-screen text-text">
      <ConfirmDialog
        isOpen={!!deleteSessionUid}
        title="Delete session"
        message={(() => {
          const target = (sessions ?? []).find(s => s.uid === deleteSessionUid);
          return target
            ? `Are you sure you want to delete the session of ${target.date} (${target.instrumentType})?`
            : 'Are you sure you want to delete this session?';
        })()}
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        errorMessage="Couldn't delete the session."
        onConfirm={handleDeleteSession}
        onCancel={() => setDeleteSessionUid(null)}
      />
      <ConfirmDialog
        isOpen={!!pendingMerge}
        title="Merge sessions"
        message={pendingMerge ? `${pendingMerge.message}.` : ''}
        confirmText="Merge"
        cancelText="Cancel"
        errorMessage="Couldn't merge the sessions."
        onConfirm={handleConfirmMerge}
        onCancel={() => setPendingMerge(null)}
      />
      <Page width="wide" title="My sessions" className="space-y-between-xl">
        <LiveNotice
          tone="error"
          label="Songs and topics error"
          action={(
            <button type="button" className="btn-secondary" aria-label="Retry loading songs and topics" onClick={loadSongsAndTopics}>
              Retry
            </button>
          )}
        >
          {songsAndTopicsFailed && "Couldn't load your songs and topics: the song and topic menus may be incomplete."}
        </LiveNotice>

        <Card className="space-y-between-lg">
          <div className="flex items-center justify-between">
            <SectionTitle>
              {editingSessionUid ? 'Edit session' : 'New session'}
            </SectionTitle>
          </div>
          {editingSessionUid && (
            <div className="flex items-center justify-between flex-wrap gap-between-sm rounded-lg bg-info-soft border border-info-soft-border px-inside-md py-inside-sm">
              <span className="text-sm text-text-muted">Editing session of {editingSessionLabel}</span>
              <div className="flex gap-between-sm">
                <button type="button" className="btn-secondary" onClick={resetForm} disabled={loading}>
                  Cancel edit
                </button>
                {/* The history (and its Delete buttons) is hidden while editing,
                    so deletion must be reachable from here too */}
                <button
                  type="button"
                  aria-label={`Delete session of ${editingSessionLabel}`}
                  className="btn-danger"
                  onClick={() => setDeleteSessionUid(editingSessionUid)}
                  disabled={loading}
                >
                  Delete session
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-between-sm">
            <Field label="Date" labelStyle="caps" id="session-date">
              {control => (
                <input
                  {...control}
                  type="date"
                  value={date}
                  min="1900-01-01"
                  max={today}
                  onChange={e => setDate(e.target.value)}
                  className="input-base text-sm"
                  disabled={loading}
                />
              )}
            </Field>
            <Field label="Instrument" labelStyle="caps" id="session-instrument">
              {control => (
                <Select
                  {...control}
                  value={instrumentType}
                  onValueChange={value => {
                    instrumentTouchedRef.current = true;
                    setInstrumentType(value);
                  }}
                  // Required: a session is logged for one instrument. A type the list no longer
                  // offers (a session being edited) still shows: the Select brick lists it.
                  options={instrumentTypeOptions}
                  placeholder="Select instrument"
                  size="sm"
                  disabled={loading}
                />
              )}
            </Field>
            {existingSessionForPick && (
              // #5: one session per day and instrument — say so before the submit
              // rather than surprise the user with a merged session afterwards
              <p role="note" className="md:col-span-3 text-sm text-accent-text">
                You already have a {existingSessionForPick.instrumentType} session that day — these entries will be added to it.
              </p>
            )}

            <fieldset className="md:col-span-3 space-y-between-sm mt-between-xl">
              {/* block (not float): the legend takes its own line so the first
                  entry starts below "Entries", not beside it */}
              <legend className="block w-full mb-between-sm text-xs font-semibold uppercase tracking-wide text-text-muted">
                Entries
                {/* Epic 8: the total is not entered — it's the sum of the entries' minutes, live.
                    #395: written after the title like the History writes a day ("· 40 min"),
                    nothing at 0 (no entry timed yet). */}
                {enteredMinutesSum > 0 && <span className="normal-case tracking-normal font-normal"> · {enteredMinutesSum} min</span>}
              </legend>
              {entries.length > 0 && (
                <ul aria-label="Entries" className="space-y-between-sm">
                  {entries.map((entry, index) => (
                    // A narrow card (a phone) puts the name on its own line, minutes and ✕ under it:
                    // on one line the name would shrink to a few letters.
                    <Card as="li" key={entry.key} tone="nested" padding="sm" className="flex flex-wrap items-center gap-between-sm">
                      <span className="w-full @sm:w-auto @sm:flex-1 min-w-0 truncate text-sm">{entryLabel(entry)}</span>
                      <input
                        aria-label={`Entry ${index + 1} minutes`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={1440}
                        value={entry.minutes}
                        onChange={e => updateEntry(entry.key, { minutes: digitsOnly(e.target.value) })}
                        className="input-base text-sm w-20"
                        disabled={loading}
                      />
                      <span aria-hidden="true" className="text-sm text-text-muted">min</span>
                      <CloseButton label={`Remove entry ${index + 1}`} onClick={() => removeEntry(entry.key)} disabled={loading} className="ml-auto @sm:ml-0" />
                    </Card>
                  ))}
                </ul>
              )}
              <EntrySearch
                // A new search for each session edited (and back to a new one): text typed and
                // left there belongs to the session it was typed for
                key={editingSessionUid ?? 'new'}
                songs={songs}
                artistAliases={artistAliases}
                topics={pinnedTopics}
                recentRefs={recentRefs}
                excludedRefs={entryRefs}
                loading={loading}
                onPick={addEntry}
                onCreate={rawText => { void handleCreateTopic(rawText); }}
              />
            </fieldset>

            {/* #395: how it went, once what was played is said */}
            <Field label="Note" labelStyle="caps" id="session-note" className="md:col-span-3 mt-between-xl">
              {control => (
                <textarea
                  {...control}
                  placeholder="How did it go? (optional)"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  className="input-base text-sm"
                  rows={2}
                  maxLength={5000}
                  disabled={loading}
                />
              )}
            </Field>

            {/* #377: the form's errors sit by its button, where the press was (#352). */}
            {formError && <div className="md:col-span-3"><FormError message={formError} attempt={submitAttempt} /></div>}

            {/* Primary action at the very bottom, below the entries — full width */}
            <div className="md:col-span-3 pt-inside-sm">
              <button
                type="submit"
                className="btn-primary w-full justify-center"
                disabled={loading || !date || !instrumentType}
              >
                {editingSessionUid ? 'Save session' : 'Log session'}
              </button>
            </div>
          </form>
        </Card>

        {/* Hidden while editing: a list of other sessions under the edit form
            reads as confusing context (northwood field feedback, 3.2). The
            live region stays MOUNTED (sr-only) — unmounting a role="status"
            silences in-flight announcements for assistive tech. Always the same
            element (a Card), so the live region is never remounted: while
            editing, `contents` drops the card's own box (border, surface,
            padding) and leaves only its children */}
        <Card className={cn(editingSessionUid ? 'contents' : 'space-y-between-lg')}>
          {!editingSessionUid && (
            <SectionTitle>History</SectionTitle>
          )}
          <div
            role="status"
            aria-label="History status"
            className={editingSessionUid ? 'sr-only' : 'text-sm text-text-muted'}
          >
            {sessionsFailed
              ? null // the LoadFailed region below speaks for a failed history
              : sessions === null
                ? 'Loading…'
                : sessions.length === 0
                  ? 'No sessions logged yet.'
                  : null}
          </div>
          <LoadFailed failed={sessionsFailed && !editingSessionUid} onRetry={loadSessions}>Couldn't load your sessions.</LoadFailed>
          {!editingSessionUid && !sessionsFailed && sessions !== null && sessions.length > 0 && (
            <ul aria-label="Session history" className="space-y-between-lg">
              {groupSessionsByDay(sessions).map(day => (
                <SessionDayGroup
                  key={day.date}
                  day={day}
                  liveNames={liveNames}
                  renderActions={session => (
                    <>
                      <button
                        type="button"
                        aria-label={`Edit session of ${session.date}`}
                        className="btn-secondary btn-sm"
                        onClick={() => startEditSession(session)}
                        disabled={loading}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete session of ${session.date}`}
                        className="btn-danger btn-sm"
                        onClick={() => setDeleteSessionUid(session.uid)}
                        disabled={loading}
                      >
                        Delete
                      </button>
                    </>
                  )}
                />
              ))}
            </ul>
          )}
        </Card>
      </Page>
    </div>
  );
}

export default MySessionsPage;

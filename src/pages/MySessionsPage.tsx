import { useEffect, useMemo, useRef, useState } from 'react';
import { useArtistAliases } from '../hooks/useArtistAliases';
import type { ArtistAlias } from '../services/artistAliasService';
import { songSearchMatcher, textSearchMatcher } from '../utils/songSearch';
import { useScrollAriaSelectedIntoView, comboboxInputAria, comboboxOptionAria } from '../utils/comboboxKeyboard';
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
import { ErrorBanner } from '../components/ErrorBanner';
import { LiveNotice } from '../components/LiveNotice';
import { LoadFailed } from '../components/LoadFailed';
import { Toast } from '../components/Toast';
import { Page } from '../components/Page';
import { songLabel } from '../utils/songLabel';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { Select } from '../components/Select';
import { SectionTitle } from '../components/Section';
import { cn } from '../utils/cn';
import { PrototypeSwitcher, SessionEntryComboProto, usePrototypeVariant } from '../components/Combobox.prototype';

type EntryDraft = {
  key: number;
  uid?: string; // present when editing an existing entry (diff-by-uid)
  label?: string; // FR4 snapshot, kept for orphan entries (refs deleted)
  ref: string; // '' | 'song:<uid>' | 'topic:<uid>'
  minutes: string;
  note: string;
};

// Accent-insensitive folding for the instant search: a French songlist must
// match "etude" against "Étude" (NFD strips combining diacritics)
function foldForSearch(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// FR12 picker as a single combobox (search + selection merged): type to filter,
// pick from the grouped suggestions below. Replaces the former search-input +
// native-select pair. Each row owns its open/highlight state, hence a component.
function EntryRefPicker({
  index,
  value,
  orphanLabel,
  songs,
  artistAliases,
  topics,
  recentRefs,
  loading,
  onPick,
  onCreate,
}: {
  index: number;
  value: string; // '' | 'song:<uid>' | 'topic:<uid>'
  orphanLabel?: string; // FR4 snapshot when the referenced entity was deleted
  songs: Song[];
  artistAliases: ArtistAlias[];
  topics: Topic[];
  recentRefs: { ref: string; label: string }[];
  loading: boolean;
  onPick: (ref: string) => void;
  onCreate: (rawText: string) => void; // story 8.2: create a topic on the fly
}) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchText, setSearchText] = useState('');
  const protoVariant = usePrototypeVariant(); // PROTOTYPE #313
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = `entry-${index}-listbox`;
  // Keep the keyboard-highlighted option visible (grouped listbox → aria-selected).
  useScrollAriaSelectedIntoView(listRef, active, open);

  // The label of the current selection. A deleted ref (orphan) falls back to its
  // FR4 snapshot; an empty ref with no snapshot shows nothing (placeholder).
  const labelForRef = (ref: string): string => {
    if (ref.startsWith('song:')) {
      const song = songs.find(s => `song:${s.uid}` === ref);
      return song ? songLabel(song) : (orphanLabel ?? '');
    }
    if (ref.startsWith('topic:')) {
      const topic = topics.find(t => `topic:${t.uid}` === ref);
      return topic ? topic.name : (orphanLabel ?? '');
    }
    return orphanLabel ?? '';
  };

  // While searching the input shows the typed query; otherwise it shows the
  // selected label — so the field always reflects the actual ref at rest.
  const display = searching ? searchText : labelForRef(value);
  const query = searching ? foldForSearch(searchText.trim()) : '';
  // #84: songs are found as in the Songlist.
  const matchesSong = songSearchMatcher(searching ? searchText : '', artistAliases);
  // Topics follow the same rule, applied to their name.
  const matchesTopicName = textSearchMatcher(searching ? searchText : '');
  // A recent ref is always a song or topic still loaded (deleted ones are left out), so it follows
  // the same rule as its group.
  const matchesRecent = (recent: { ref: string; label: string }) => {
    const song = recent.ref.startsWith('song:') ? songs.find(s => `song:${s.uid}` === recent.ref) : undefined;
    return song ? matchesSong(song) : matchesTopicName(recent.label);
  };

  // Story 8.2: `topics` arrives already pinned (system "Free practice" first,
  // user topics keep their order) — sorted once in the parent, not per row.

  // Story 8.2: when searching a non-empty text that no existing topic matches
  // exactly (accent/case-insensitive), offer to create it as a new topic.
  const rawCreateText = searchText.trim();
  const hasExactTopic = topics.some(t => foldForSearch(t.name) === query);
  const showCreate = searching && rawCreateText !== '' && !hasExactTopic;

  // Grouped, in display order (Recent first), empty groups dropped. A running
  // counter gives each visible option a stable index for keyboard navigation,
  // robust to the same ref appearing in both Recent and Songs. The Create
  // option lives in its own group at the very bottom and gets an idx too, so it
  // is keyboard-navigable like the rest.
  let counter = 0;
  const groups = [
    { label: 'Recent', options: recentRefs.filter(matchesRecent).map(r => ({ value: r.ref, label: r.label })) },
    { label: 'Songs', options: songs.filter(matchesSong).map(s => ({ value: `song:${s.uid}`, label: songLabel(s) })) },
    { label: 'Topics', options: topics.filter(t => matchesTopicName(t.name)).map(t => ({ value: `topic:${t.uid}`, label: t.name })) },
    { label: 'Create', options: showCreate ? [{ value: `create:${rawCreateText}`, label: `Create topic "${rawCreateText}"` }] : [] },
  ]
    .filter(group => group.options.length > 0)
    .map(group => ({ label: group.label, options: group.options.map(o => ({ ...o, idx: counter++ })) }));
  const flat = groups.flatMap(group => group.options);

  const pick = (option: { value: string }) => {
    // Story 8.2: the Create sentinel routes to the parent's create handler
    // instead of selecting an existing ref.
    if (option.value.startsWith('create:')) {
      onCreate(option.value.slice('create:'.length));
    } else {
      onPick(option.value);
    }
    setSearching(false);
    setSearchText('');
    setActive(-1);
    setOpen(false);
  };

  if (protoVariant) {
    return (
      <SessionEntryComboProto
        variant={protoVariant}
        index={index}
        display={display}
        searchText={searchText}
        onSearch={text => { setSearchText(text); setSearching(true); }}
        onFocusReset={() => setSearching(false)}
        groups={groups}
        onPick={pick}
        disabled={loading}
      />
    );
  }

  return (
    <div className="relative w-full sm:flex-1 min-w-0">
      <input
        aria-label={`Entry ${index + 1}`}
        {...comboboxInputAria(listId, open, active)}
        autoComplete="off"
        placeholder="Search a song or topic…"
        value={display}
        onFocus={e => { setSearching(false); setActive(-1); setOpen(true); e.target.select(); }}
        onChange={e => { setSearchText(e.target.value); setSearching(true); setActive(-1); setOpen(true); }}
        onBlur={() => window.setTimeout(() => { setOpen(false); setSearching(false); }, 150)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive(a => Math.min(a + 1, flat.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(a => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') {
            // Never submit the session from the picker — pick the highlighted
            // option, or just swallow the keystroke
            e.preventDefault();
            if (open && active >= 0 && flat[active]) pick(flat[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setActive(-1);
          } else if (e.key === 'Tab') {
            setOpen(false); // close now so Tab moves on without the list lingering
            setActive(-1);
          }
        }}
        className="input-base text-sm"
        disabled={loading}
      />
      {open && groups.length > 0 && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={`Entry ${index + 1} suggestions`}
          className="listbox-base z-20 max-h-64"
        >
          {groups.map(group => (
            <div role="group" aria-label={group.label} key={group.label}>
              <div aria-hidden="true" className="px-inside-md pt-inside-sm pb-inside-xs text-xs font-semibold uppercase tracking-wide text-text-subtle">
                {group.label}
              </div>
              {group.options.map(option => (
                <button
                  key={option.value}
                  type="button"
                  {...comboboxOptionAria(listId, option.idx, active)}
                  onMouseEnter={() => setActive(option.idx)}
                  // onMouseDown (not onClick): fire before the input's blur so the
                  // pick is not cancelled by the dropdown closing
                  onMouseDown={e => { e.preventDefault(); pick(option); }}
                  className={cn('block w-full text-left px-inside-md py-inside-sm text-sm text-text', option.idx === active && 'bg-accent-soft')}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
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
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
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

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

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
  // once here (stable, system-first) and shared by every entry row's picker.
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

  const addEntry = () => {
    entryKeyRef.current += 1;
    setEntries(prev => [...prev, { key: entryKeyRef.current, ref: '', minutes: '', note: '' }]);
  };

  const updateEntry = (key: number, patch: Partial<EntryDraft>) => {
    setEntries(prev => prev.map(e => (e.key === key ? { ...e, ...patch } : e)));
  };

  const removeEntry = (key: number) => {
    setEntries(prev => prev.filter(e => e.key !== key));
  };

  // Story 8.2 (FR26): create a topic from the entry picker and select it for the
  // current entry, without closing or submitting the session form. A 409 (the
  // topic already exists, case/accents aside) is not an error — we select the
  // existing one instead, reloading the topics if it isn't in state yet.
  const handleCreateTopic = async (key: number, rawText: string) => {
    const name = rawText.trim();
    if (!name) return;
    try {
      const created = await topicService.create({ name });
      setTopics(prev => [created, ...prev]);
      updateEntry(key, { ref: `topic:${created.uid}` });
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
          updateEntry(key, { ref: `topic:${existing.uid}` });
        } else {
          showToast(`A topic matching "${name}" already exists`);
        }
      } else {
        showToast('Could not add topic');
      }
    }
  };

  const showToast = (message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2500);
  };

  const resetForm = () => {
    setEditingSessionUid(null);
    setEditingSessionLabel('');
    setDate(todayLocalDate());
    setInstrumentType('');
    setNote('');
    setEntries([]);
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
      const isOrphan = !item.songUid && !item.topicUid;
      return {
        key: entryKeyRef.current,
        uid: item.uid,
        // label is only kept for orphan entries: it is the snapshot the combobox
        // shows when the ref was deleted; non-orphan entries resolve their label
        // from the live songlist/topics instead
        label: isOrphan ? item.label : undefined,
        ref: item.songUid ? `song:${item.songUid}` : item.topicUid ? `topic:${item.topicUid}` : '',
        minutes: item.minutes != null ? String(item.minutes) : '',
        note: item.note ?? '',
      };
    }));
    setError(null);
    // Move focus into the form: without it a keyboard/screen-reader user gets
    // no perceivable cue that the top form switched to edit mode
    document.getElementById('session-date')?.focus();
  };

  const handleDeleteSession = async () => {
    if (!deleteSessionUid) return;
    const uid = deleteSessionUid;
    // Close the dialog before the request: prevents a double-click from firing
    // a duplicate DELETE, and keeps the error banner visible if the call fails.
    setDeleteSessionUid(null);
    try {
      setLoading(true);
      setError(null);
      await practiceSessionService.remove(uid);
      setSessions(prev => (prev ?? []).filter(s => s.uid !== uid));
      if (editingSessionUid === uid) resetForm();
      showToast('Session deleted');
    } catch {
      setError('Failed to delete session');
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
    showToast(updated.merged ? `Merged into your ${updated.instrumentType} session` : 'Session updated');
  };

  const handleConfirmMerge = async () => {
    if (!pendingMerge || !editingSessionUid) return;
    const { payload } = pendingMerge;
    setPendingMerge(null);
    try {
      setLoading(true);
      setError(null);
      finishUpdate(await practiceSessionService.update(editingSessionUid, { ...payload, confirmMerge: true }));
    } catch {
      setError('Failed to update session');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !instrumentType) return;
    // Recompute "today" at submit time: the render-time value goes stale if
    // the page stays open across local midnight.
    const submitToday = todayLocalDate();
    if (date > submitToday) {
      setError('Date cannot be in the future');
      return;
    }
    // An entry row without a song/topic would be silently dropped — refuse
    // instead of losing data. Exception: an existing orphan entry (uid + FR4
    // label, refs deleted) legitimately has no ref — "no ref" means "keep its
    // snapshot label".
    if (entries.some(e => e.ref === '' && !(e.uid && e.label))) {
      setError('Each entry needs a song or topic — fill or remove empty entries');
      return;
    }
    try {
      setLoading(true);
      submitInFlightRef.current = true;
      setError(null);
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
          note: e.note.trim() || undefined,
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
            note: e.note.trim() || undefined,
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
        showToast(created.merged
          ? `Added ${loggedAsFreePractice ? 'Free practice ' : ''}to your ${created.instrumentType} session`
          : loggedAsFreePractice
            ? 'Logged as Free practice'
            : 'Session logged');
      }
    } catch (err) {
      const generic = editingSessionUid ? 'Failed to update session' : 'Failed to log session';
      setError(err instanceof Error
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
        onConfirm={handleDeleteSession}
        onCancel={() => setDeleteSessionUid(null)}
      />
      <ConfirmDialog
        isOpen={!!pendingMerge}
        title="Merge sessions"
        message={pendingMerge ? `${pendingMerge.message}.` : ''}
        confirmText="Merge"
        cancelText="Cancel"
        onConfirm={handleConfirmMerge}
        onCancel={() => setPendingMerge(null)}
      />
      {/* The shared toast keeps its live region mounted itself (#153). */}
      <Toast message={toastMessage} />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <Page width="wide" title="My sessions" className="space-y-between-xl">
        <PrototypeSwitcher />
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

        {/* relative z-20: the entry picker dropdown overflows the card bottom —
            this lifts the whole form card above the History card so the dropdown
            is not painted under it */}
        <Card className="space-y-between-lg relative z-20">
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
            <div className="flex flex-col gap-between-xs">
              {/* Epic 8: the total is no longer entered — it's the read-only sum
                  of the entries' minutes, recomputed live as entries change. */}
              <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                Total
              </span>
              <output
                aria-label="Total minutes"
                className="text-sm flex items-center min-h-10 text-text-muted"
              >
                {/* Neutral dash at 0 (no entries timed yet), matching the history
                    and heatmap which omit "· X min" when the sum is 0. */}
                {enteredMinutesSum > 0 ? `${enteredMinutesSum} min` : '—'}
              </output>
            </div>
            {existingSessionForPick && (
              // #5: one session per day and instrument — say so before the submit
              // rather than surprise the user with a merged session afterwards
              <p role="note" className="md:col-span-3 text-sm text-accent-text">
                You already have a {existingSessionForPick.instrumentType} session that day — these entries will be added to it.
              </p>
            )}
            <Field label="Note" labelStyle="caps" id="session-note" className="md:col-span-3">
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

            <fieldset className="md:col-span-3 space-y-between-sm mt-between-xl">
              {/* block (not float): the legend takes its own line so the first
                  entry row starts below "Entries", not beside it */}
              <legend className="block w-full mb-between-sm text-xs font-semibold uppercase tracking-wide text-text-muted">
                Entries
              </legend>
              {entries.map((entry, index) => {
                return (
                <div key={entry.key} className="flex flex-col sm:flex-row sm:items-center gap-between-sm">
                  <EntryRefPicker
                    index={index}
                    value={entry.ref}
                    // Only orphan entries (uid + snapshot, ref deleted) carry a
                    // fallback label; a fresh empty row has none
                    orphanLabel={entry.uid && entry.label ? entry.label : undefined}
                    songs={songs}
                    artistAliases={artistAliases}
                    topics={pinnedTopics}
                    recentRefs={recentRefs}
                    loading={loading}
                    onPick={ref => {
                      const patch: Partial<EntryDraft> = { ref };
                      // FR24 (extended): pre-fill the minutes from the song's
                      // duration, only when the user hasn't typed anything (never
                      // overwrite). Topics and songs without a duration: nothing.
                      if (entry.minutes === '' && ref.startsWith('song:')) {
                        const song = songs.find(s => s.uid === ref.slice('song:'.length));
                        const mins = secondsToWholeMinutes(song?.durationSeconds);
                        if (mins !== null) patch.minutes = String(mins);
                      }
                      updateEntry(entry.key, patch);
                    }}
                    onCreate={rawText => handleCreateTopic(entry.key, rawText)}
                  />
                  <input
                    aria-label={`Entry ${index + 1} minutes`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1440}
                    placeholder="Min"
                    value={entry.minutes}
                    onChange={e => updateEntry(entry.key, { minutes: digitsOnly(e.target.value) })}
                    className="input-base text-sm sm:w-20 sm:flex-none"
                    disabled={loading}
                  />
                  <input
                    aria-label={`Entry ${index + 1} note`}
                    placeholder="e.g. 30 BPM"
                    value={entry.note}
                    onChange={e => updateEntry(entry.key, { note: e.target.value })}
                    className="input-base text-sm sm:w-40 sm:flex-none"
                    maxLength={1000}
                    disabled={loading}
                  />
                  <button
                    type="button"
                    aria-label={`Remove entry ${index + 1}`}
                    className="shrink-0 justify-center btn-danger"
                    onClick={() => removeEntry(entry.key)}
                    disabled={loading}
                  >
                    Remove
                  </button>
                </div>
                );
              })}
              <button
                type="button"
                className="w-full inline-flex items-center justify-center gap-between-sm px-inside-lg py-inside-md rounded-full border-2 border-dashed border-accent-border text-accent-text font-semibold hover:bg-accent-soft motion-safe:transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={addEntry}
                disabled={loading}
              >
                <span aria-hidden="true" className="text-lg leading-none">＋</span>
                Add entry
              </button>
            </fieldset>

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

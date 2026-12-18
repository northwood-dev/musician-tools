import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { practiceSessionService, sumSessionMinutes, type DayPlay, type HeatmapDay, type PracticeSession } from '../services/practiceSessionService';
import { SessionHistoryCard } from '../components/SessionHistoryCard';
import { toLiveNames } from '../utils/liveNames';
import { sortByInstrument } from '../utils/sessionDays';
import { songService, type Song } from '../services/songService';
import { topicService, type Topic } from '../services/topicService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { buildYearGrid, computeLevels, formatLocalDate } from '../utils/heatmap';
import { Page } from '../components/Page';
import { SongInline } from '../components/SongName';
import { Card } from '../components/Card';
import { SectionTitle } from '../components/Section';
import { cn } from '../utils/cn';
import { plural } from '../utils/plural';
import { useToast } from '../contexts/ToastContext';
import { LoadFailed } from '../components/LoadFailed';

// Non-punitive palette (FR18): empty days stay neutral, activity ramps green
// (the heat-* tokens). No red, no streak counters, no guilt-tripping copy
// anywhere on this page.
const LEVEL_CLASSES = [
  // Empty days must read as cells, not blend into the page surface
  // (northwood's field feedback) — still neutral, never aggressive (FR18).
  // NOT shown in the legend: an empty day is not an activity level
  'bg-heat-0',
  // The whole ramp starts saturated: level 1 must be unmistakably green on
  // the cards in both modes (northwood field feedback, iterated)
  'bg-heat-1',
  'bg-heat-2',
  'bg-heat-3',
  'bg-heat-4',
];

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// All 7 labels: the GitHub-style sparse labelling (Mon/Wed/Fri) reads as
// "3-day weeks" to first-time users (northwood's field feedback)
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function MyHeatmapPage() {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [days, setDays] = useState<HeatmapDay[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [focusedDate, setFocusedDate] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [daySessions, setDaySessions] = useState<PracticeSession[] | null>(null);
  const dayTotalMinutes = (daySessions ?? []).reduce((sum, session) => sum + sumSessionMinutes(session), 0);
  const [dayPlays, setDayPlays] = useState<DayPlay[] | null>(null);
  const [dayFailed, setDayFailed] = useState(false);
  const [playsFailed, setPlaysFailed] = useState(false);
  const [dayReloadToken, setDayReloadToken] = useState(0); // the day's Retry (#385)
  const [deleteSessionUid, setDeleteSessionUid] = useState<string | null>(null);
  const [deleteInFlight, setDeleteInFlight] = useState(false);
  const toast = useToast();
  // Bumped to refetch the grid: after a deletion (the day's aggregate changed) and by the failed
  // load's Retry (#385). A deletion keeps the grid on screen meanwhile; Retry starts empty.
  const [heatmapVersion, setHeatmapVersion] = useState(0);
  // Songlist and topics, loaded once: day-detail entries show their live names
  // (#13, #16) — same as the Sessions history. Purely cosmetic: a load failure
  // falls back to the entry's snapshot label.
  const [songs, setSongs] = useState<Song[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  // Mirrors selectedDate for async completions (a slow DELETE must not touch
  // the panel of a day selected afterwards)
  const selectedDateRef = useRef<string | null>(null);

  useEffect(() => {
    // Cancellation guard: rapid year changes (or a delete-refetch racing a
    // year change) must never let a stale response paint the wrong year
    let cancelled = false;
    setFailed(false);
    (async () => {
      try {
        const data = await practiceSessionService.getHeatmap(year);
        if (!cancelled) setDays(data ?? []);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [year, heatmapVersion]);

  // Songlist and topics fetched once on mount: the live names are a display-only
  // enrichment of the day-detail entries (Story 5.5 "Artist - Title" consistency,
  // #16 topic names). Each load fails on its own and is swallowed — the snapshot
  // label still renders.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [songsResult, topicsResult] = await Promise.allSettled([songService.getAllSongs(), topicService.getAll()]);
      if (cancelled) return;
      if (songsResult.status === 'fulfilled') setSongs(songsResult.value ?? []);
      if (topicsResult.status === 'fulfilled') setTopics(topicsResult.value ?? []);
    })();
    return () => { cancelled = true; };
  }, []);

  // Day detail (FR16): sessions and projected plays (FR22) fetched in parallel
  // per selected day; a slow response for a previously selected day must not
  // land on the current one. allSettled: each list fails independently — the
  // surviving one still renders, with a failure message for the other.
  useEffect(() => {
    selectedDateRef.current = selectedDate;
    // A pending delete dialog must not survive a context change
    setDeleteSessionUid(null);
    if (!selectedDate) {
      setDaySessions(null);
      setDayPlays(null);
      setDayFailed(false);
      setPlaysFailed(false);
      return;
    }
    let cancelled = false;
    setDaySessions(null);
    setDayPlays(null);
    setDayFailed(false);
    setPlaysFailed(false);
    (async () => {
      const [sessionsResult, playsResult] = await Promise.allSettled([
        practiceSessionService.getAll(selectedDate),
        practiceSessionService.getDayPlays(selectedDate),
      ]);
      if (cancelled) return;
      if (sessionsResult.status === 'fulfilled') setDaySessions(sessionsResult.value ?? []);
      else setDayFailed(true);
      if (playsResult.status === 'fulfilled') setDayPlays(playsResult.value ?? []);
      else setPlaysFailed(true);
    })();
    return () => { cancelled = true; };
  }, [selectedDate, dayReloadToken]);

  const handleDeleteSession = async () => {
    if (!deleteSessionUid) return;
    const uid = deleteSessionUid;
    const dayAtDelete = selectedDateRef.current;
    // #379: the window stays open during the request (it blocks a second press itself) and
    // closes on success; a failure rejects, so it shows in the window (#352), as on Sessions.
    setDeleteInFlight(true);
    try {
      await practiceSessionService.remove(uid);
      setDeleteSessionUid(null);
      toast.success('Session deleted.');
      // The grid refetches regardless; the PANEL is only touched if the user
      // is still on the day the deletion was issued from (a null daySessions
      // means a fresh fetch is in flight — never fake an empty day)
      setHeatmapVersion(v => v + 1);
      if (dayAtDelete && selectedDateRef.current === dayAtDelete) {
        setDaySessions(prev => (prev === null ? prev : prev.filter(s => s.uid !== uid)));
        // 4.2: deleting a session CASCADES its linked plays, so the "Played"
        // list is now stale. Refetch it from the server (we cannot know which
        // plays cascaded optimistically). A separate try: a plays-refresh
        // failure must not report the (successful) delete as failed.
        try {
          const freshPlays = await practiceSessionService.getDayPlays(dayAtDelete);
          if (selectedDateRef.current === dayAtDelete) setDayPlays(freshPlays ?? []);
        } catch {
          // Keep the current list rather than blanking it; a reload reconciles
        }
      }
    } finally {
      setDeleteInFlight(false);
    }
  };

  const changeYear = (delta: number) => {
    const next = year + delta;
    setYear(next);
    setSelectedDate(null);
    setFocusedDate(null);
    setDeleteSessionUid(null);
    setDays(null);
    setFailed(false);
    // A bound can disable the button under keyboard focus — keep focus alive
    if (delta > 0 && next >= currentYear) {
      document.getElementById('heatmap-prev-year')?.focus();
    }
    if (delta < 0 && next <= 1900) {
      document.getElementById('heatmap-next-year')?.focus();
    }
  };

  // Entries show the live names from the songlist and topics (#13, #16); the
  // item's snapshot label only stands for a deleted song or topic (orphan entry).
  const liveNames = useMemo(() => toLiveNames(songs, topics), [songs, topics]);

  const grid = useMemo(() => buildYearGrid(year), [year]);
  const levelFor = useMemo(() => computeLevels(days ?? []), [days]);
  const dayByDate = useMemo(() => new Map((days ?? []).map(d => [d.date, d])), [days]);

  // Since 4.1, a "Mark as Played" creates both a SongPlay and a session entry,
  // so the same song would appear twice in the panel. Hide a play only when the
  // SAME song is a session entry on the SAME instrument that day — keyed on
  // (instrument, songUid). A different-instrument play (e.g. a Bass play of a
  // song that also sits in a Guitar session) or a no-instrument play stays
  // visible; it is genuine history, not a mirror of the session entry.
  const visiblePlays = useMemo(() => {
    if (!dayPlays) return dayPlays;
    const sessionKeys = new Set(
      (daySessions ?? []).flatMap(s =>
        (s.items ?? [])
          .filter(i => !!i.songUid)
          .map(i => `${s.instrumentType}|${i.songUid}`)
      )
    );
    return dayPlays.filter(play => !sessionKeys.has(`${play.instrumentType}|${play.songUid}`));
  }, [dayPlays, daySessions]);

  // Month labels above the columns: shown on the first week containing the 1st
  const monthByWeek = useMemo(() => grid.weeks.map(week => {
    const firstOfMonth = week.find(date => date !== null && date.endsWith('-01'));
    return firstOfMonth ? MONTH_LABELS[Number(firstOfMonth.slice(5, 7)) - 1] : null;
  }), [grid]);

  // Guard against a stale focusedDate (e.g. the year rolled over while the
  // page was mounted): the grid must always keep one tabbable cell
  const tabbableDate = focusedDate && grid.days.includes(focusedDate) ? focusedDate : grid.days[0];

  // A discreet marker on today's cell (northwood field feedback) — an outline,
  // not a ring, so it stacks with the selection ring instead of replacing it
  const todayStr = formatLocalDate(new Date());

  const labelFor = (date: string): string => {
    // "today" must not be conveyed by the amber outline alone (a11y/NFR6)
    const todaySuffix = date === todayStr ? ' (today)' : '';
    const day = dayByDate.get(date);
    if (!day) return `${date} — no practice${todaySuffix}`;
    const playCount = day.playCount ?? 0;
    const playsPart = `${playCount} ${plural(playCount, 'play')}`;
    // Play-only day (FR22 retro-import): presence, not a session
    if (day.sessionCount === 0) {
      return (playCount > 0 ? `${date} — played (${playsPart})` : `${date} — no practice`) + todaySuffix;
    }
    const minutesPart = `${day.totalMinutes} ${plural(day.totalMinutes, 'minute')}`;
    // #5: one session per day and instrument, so naming the instruments says
    // more than a session count ("54 minutes · Bass, Guitar"). Older payloads
    // without instruments keep the count.
    const hasInstruments = !!day.instruments && day.instruments.length > 0;
    const separator = hasInstruments ? ' · ' : ', ';
    const whatPart = hasInstruments
      ? (day.instruments ?? []).join(', ')
      : `${day.sessionCount} ${plural(day.sessionCount, 'session')}`;
    const base = `${date} — ${minutesPart}${separator}${whatPart}`;
    return (playCount > 0 ? `${base}${separator}${playsPart}` : base) + todaySuffix;
  };

  // Roving tabindex (NFR6), APG grid pattern: the DOM rows are weekdays, so
  // Right/Left = next/previous cell in the row (= ±1 week = ±7 days) and
  // Down/Up = same column next/previous row (= ±1 day). At an edge, focus
  // does NOT move (no clamping across rows). Modifier chords (Alt+Arrow =
  // browser back…) are left alone. Home/End jump within the row.
  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const currentIndex = grid.days.indexOf(tabbableDate);
    if (currentIndex === -1) return;

    // APG activation: Enter/Space toggles the focused day's detail (FR16);
    // re-activating the selected day closes the panel
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedDate(prev => (prev === tabbableDate ? null : tabbableDate));
      return;
    }

    let nextIndex: number;
    switch (e.key) {
      case 'ArrowDown': nextIndex = currentIndex + 1; break;
      case 'ArrowUp': nextIndex = currentIndex - 1; break;
      case 'ArrowRight': nextIndex = currentIndex + 7; break;
      case 'ArrowLeft': nextIndex = currentIndex - 7; break;
      case 'Home': {
        nextIndex = currentIndex;
        while (nextIndex - 7 >= 0) nextIndex -= 7;
        break;
      }
      case 'End': {
        nextIndex = currentIndex;
        while (nextIndex + 7 < grid.days.length) nextIndex += 7;
        break;
      }
      default: return;
    }
    e.preventDefault();
    if (nextIndex < 0 || nextIndex >= grid.days.length || nextIndex === currentIndex) return;
    const nextDate = grid.days[nextIndex];
    setFocusedDate(nextDate);
    document.getElementById(`heatmap-day-${nextDate}`)?.focus();
  };

  return (
    <div className="min-h-screen text-text">
      <ConfirmDialog
        isOpen={!!deleteSessionUid}
        title="Delete session"
        message={(() => {
          const target = (daySessions ?? []).find(s => s.uid === deleteSessionUid);
          return target
            ? `Are you sure you want to delete the session of ${target.date} (${target.instrumentType})?`
            : 'Are you sure you want to delete this session?';
        })()}
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        onConfirm={handleDeleteSession}
        onCancel={() => setDeleteSessionUid(null)}
        errorMessage="Couldn't delete the session."
      />
      <Page width="wide" title="Practice heatmap" className="space-y-between-xl">
        <Card className="space-y-between-lg">
          <div className="flex items-center justify-between flex-wrap gap-between-sm">
            <SectionTitle>{year}</SectionTitle>
            <div className="flex items-center gap-between-sm">
              <button
                type="button"
                id="heatmap-prev-year"
                aria-label="Previous year"
                className="btn-secondary"
                onClick={() => changeYear(-1)}
                disabled={year <= 1900}
              >
                ← {year - 1}
              </button>
              <button
                type="button"
                id="heatmap-next-year"
                aria-label="Next year"
                className="btn-secondary"
                onClick={() => changeYear(1)}
                disabled={year >= currentYear}
              >
                {year + 1} →
              </button>
            </div>
          </div>

          {/* #385: says what didn't load, with Retry (#352); the year arrows stay usable. */}
          <LoadFailed failed={failed} onRetry={() => { setDays(null); setHeatmapVersion(v => v + 1); }}>Couldn't load the heatmap.</LoadFailed>
          <div role="status" aria-label="Heatmap status" className="text-sm text-text-muted">
            {failed
              ? null
              : days === null
                ? 'Loading…'
                : days.length === 0
                  ? `No practice logged in ${year} yet.`
                  : null}
          </div>

          {!failed && days !== null && (
            <div className="overflow-x-auto pb-inside-sm">
              <div className="inline-flex flex-col gap-between-xs">
                {/* Month labels row: a spacer as wide as the weekday labels
                    column keeps each label over its week */}
                <div className="flex gap-between-xs" aria-hidden="true">
                  <div className="w-8 shrink-0" />
                  {monthByWeek.map((label, weekIndex) => (
                    <div key={weekIndex} className="w-3 text-2xs text-text-subtle overflow-visible whitespace-nowrap">
                      {label ?? ''}
                    </div>
                  ))}
                </div>
                <div className="flex gap-between-xs">
                  {/* Weekday labels column */}
                  <div className="flex flex-col gap-between-xs w-8" aria-hidden="true">
                    {WEEKDAY_LABELS.map((label, dayIndex) => (
                      <div key={dayIndex} className="h-3 text-2xs leading-3 text-text-subtle">{label}</div>
                    ))}
                  </div>
                  {/* APG-conformant structure: each ARIA row IS a weekday row
                      (Mon..Sun), cells run left-to-right across the weeks —
                      DOM order matches what arrow keys and screen readers
                      announce. Padding cells stay out of the a11y tree. */}
                  <div
                    role="grid"
                    aria-label={`Practice heatmap ${year}`}
                    className="flex flex-col gap-between-xs"
                    onKeyDown={handleGridKeyDown}
                  >
                    {Array.from({ length: 7 }, (_, dayOfWeek) => (
                      <div key={dayOfWeek} role="row" className="flex gap-between-xs">
                        {grid.weeks.map((week, weekIndex) => {
                          const date = week[dayOfWeek];
                          return date === null ? (
                            <div key={`pad-${weekIndex}`} className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <div
                              key={date}
                              id={`heatmap-day-${date}`}
                              role="gridcell"
                              tabIndex={date === tabbableDate ? 0 : -1}
                              aria-label={labelFor(date)}
                              aria-selected={date === selectedDate}
                              title={labelFor(date)}
                              onFocus={() => setFocusedDate(date)}
                              onClick={() => {
                                setFocusedDate(date);
                                // Clicking the selected day again closes the panel
                                setSelectedDate(prev => (prev === date ? null : date));
                              }}
                              className={cn('w-3 h-3 rounded-cell cursor-pointer', LEVEL_CLASSES[levelFor(date)], date === selectedDate && 'ring-2 ring-accent-control', date === todayStr && 'outline-solid outline-1 outline-heat-today')}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
                {/* Legend — a quiet scale, not a scoreboard */}
                <div className="flex items-center gap-between-xs justify-end text-2xs text-text-subtle" aria-hidden="true">
                  <span>Less</span>
                  {/* Activity levels only — the empty-day gray was mistaken
                      for the lowest level (northwood field feedback) */}
                  {LEVEL_CLASSES.slice(1).map((cls, level) => (
                    <div key={level} className={cn('w-3 h-3 rounded-cell', cls)} />
                  ))}
                  <span>More</span>
                </div>
              </div>
            </div>
          )}
        </Card>

        {selectedDate && (
          <Card className="space-y-between-lg">
            {/* The DATEONLY string is displayed verbatim (FR19 read-side trap) */}
            <SectionTitle>
              {selectedDate}
              {/* #5: the day total, as in the history's day header */}
              {dayTotalMinutes > 0 ? (
                <span className="ml-between-sm text-sm font-normal text-text-muted">· {dayTotalMinutes} min</span>
              ) : null}
            </SectionTitle>
            {/* #385: one block, one Retry for the whole day (#352); what loaded stays shown. Only
                claim a total loss when there is truly nothing to show. */}
            <LoadFailed
              failed={dayFailed || playsFailed}
              onRetry={() => setDayReloadToken(t => t + 1)}
              label="Day loading error"
            >
              {dayFailed
                ? dayPlays !== null
                  ? "Couldn't load this day's sessions."
                  : "Couldn't load this day."
                : "Couldn't load this day's plays."}
            </LoadFailed>
            <div role="status" aria-label="Day detail status" className="text-sm text-text-muted">
              {dayFailed || playsFailed
                ? null
                : daySessions === null || dayPlays === null
                    ? 'Loading…'
                    : daySessions.length === 0 && dayPlays.length === 0
                      ? `No practice on ${selectedDate}.`
                      : null}
            </div>
            {/* No dead-end CTA: a future day cannot be logged (the target form
                rejects future dates), so the link is simply not offered */}
            {!dayFailed && daySessions !== null && daySessions.length === 0
              && selectedDate <= formatLocalDate(new Date()) && (
              <Link
                to={`/my-sessions?date=${selectedDate}`}
                className="btn-secondary inline-flex items-center"
              >
                Log a session for this day
              </Link>
            )}
            {!dayFailed && daySessions !== null && daySessions.length > 0 && (
              <ul aria-label="Day sessions" className="space-y-between-md">
                {sortByInstrument(daySessions).map(session => (
                  <SessionHistoryCard
                    key={session.uid}
                    session={session}
                    liveNames={liveNames}
                    showDate={false}
                    actions={
                      <>
                        <Link
                          to={`/my-sessions?edit=${session.uid}`}
                          aria-label={`Edit session of ${session.date}`}
                          className="btn-secondary btn-sm"
                        >
                          Edit
                        </Link>
                        <button
                          type="button"
                          aria-label={`Delete session of ${session.date}`}
                          className="btn-danger btn-sm"
                          onClick={() => setDeleteSessionUid(session.uid)}
                          disabled={deleteInFlight}
                        >
                          Delete
                        </button>
                      </>
                    }
                  />
                ))}
              </ul>
            )}
            {/* Projected play history (FR22), below the real sessions:
                presence markers, deliberately more sober than session cards —
                no duration, no actions (a play is not an editable session).
                Independent of dayFailed: loaded plays survive a sessions
                failure. */}
            {visiblePlays !== null && visiblePlays.length > 0 && (
              <ul aria-label="Day plays" className="space-y-between-xs">
                {visiblePlays.map(play => (
                  <li key={play.uid} className="text-sm text-text-muted pl-inside-md border-l-2 border-border wrap-break-word">
                    <SongInline song={play} />
                    {play.instrumentType ? <span className="text-text-subtle"> · {play.instrumentType}</span> : null}
                    <span className="text-text-subtle italic"> · Played</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </Page>
    </div>
  );
}

export default MyHeatmapPage;

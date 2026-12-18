import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MyHeatmapPage from '../pages/MyHeatmapPage';
import { practiceSessionService } from '../services/practiceSessionService';
import { songService } from '../services/songService';
import { topicService } from '../services/topicService';
import { buildYearGrid, formatLocalDate } from '../utils/heatmap';
import { ROUTER_FUTURE } from '../routerFuture';
import { ToastProvider } from '../contexts/ToastProvider';

jest.mock('../services/practiceSessionService', () => ({
  // Keep the real pure helpers (e.g. sumSessionMinutes); only the API object is mocked
  ...jest.requireActual('../services/practiceSessionService'),
  practiceSessionService: {
    getHeatmap: jest.fn(),
    getAll: jest.fn(),
    getDayPlays: jest.fn(),
    remove: jest.fn(),
  },
}));

jest.mock('../services/songService', () => ({
  songService: {
    getAllSongs: jest.fn(),
  },
}));

jest.mock('../services/topicService', () => ({
  topicService: {
    getAll: jest.fn(),
  },
}));

const mockedService = practiceSessionService as jest.Mocked<typeof practiceSessionService>;
const mockedSongService = songService as jest.Mocked<typeof songService>;
const mockedTopicService = topicService as jest.Mocked<typeof topicService>;

const YEAR = new Date().getFullYear();
const isLeap = (YEAR % 4 === 0 && YEAR % 100 !== 0) || YEAR % 400 === 0;
const DAYS_IN_YEAR = isLeap ? 366 : 365;
const TODAY = formatLocalDate(new Date());

beforeEach(() => {
  jest.clearAllMocks();
  mockedService.getHeatmap.mockResolvedValue([]);
  mockedService.getAll.mockResolvedValue([]);
  mockedService.getDayPlays.mockResolvedValue([]);
  mockedSongService.getAllSongs.mockResolvedValue([]);
  mockedTopicService.getAll.mockResolvedValue([]);
});

// <Link> requires a Router context since 3.2
function renderPage() {
  return render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MyHeatmapPage /></MemoryRouter></ToastProvider>);
}

// The console.error of a rejected confirm (ConfirmDialog logs it) must not leak.
afterEach(() => { jest.restoreAllMocks(); });

test('today\'s cell carries a discreet marker, other days do not (field feedback)', async () => {
  renderPage();

  // "today" is announced in the label, not by the discreet outline alone (a11y)
  const today = await screen.findByLabelText(`${TODAY} — no practice (today)`);
  expect(today.className).toContain('outline-heat-today');

  // A different empty day has neither the marker nor the suffix
  const otherDay = TODAY.endsWith('-01') ? `${YEAR}-01-15` : `${YEAR}-01-01`;
  const other = screen.getByLabelText(`${otherDay} — no practice`);
  expect(other.className).not.toContain('outline-heat-today');
});

test('renders one gridcell per day of the current year', async () => {
  renderPage();

  const grid = await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` });
  expect(within(grid).getAllByRole('gridcell')).toHaveLength(DAYS_IN_YEAR);
  expect(mockedService.getHeatmap).toHaveBeenCalledWith(YEAR);
});

test('active days carry textual alternatives, empty days stay neutral (FR18/NFR6)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 120, sessionCount: 2 },
    { date: `${YEAR}-03-11`, totalMinutes: 1, sessionCount: 1 },
  ]);

  renderPage();

  expect(await screen.findByLabelText(`${YEAR}-03-10 — 120 minutes, 2 sessions`)).toBeInTheDocument();
  expect(screen.getByLabelText(`${YEAR}-03-11 — 1 minute, 1 session`)).toBeInTheDocument();
  expect(screen.getByLabelText(`${YEAR}-01-15 — no practice`)).toBeInTheDocument();
});

test('a zero-minute session day lights up at the minimal level (FR15)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 0, sessionCount: 1 },
    { date: `${YEAR}-03-11`, totalMinutes: 100, sessionCount: 1 },
  ]);

  renderPage();

  const minimal = await screen.findByLabelText(`${YEAR}-03-10 — 0 minutes, 1 session`);
  expect(minimal.className).toContain('bg-heat-1');
  // An empty day stays neutral gray — never red, never aggressive
  const empty = screen.getByLabelText(`${YEAR}-01-15 — no practice`);
  expect(empty.className).toContain('bg-heat-0');
});

test('the relative scale puts the user top day at the highest level (FR15)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-01`, totalMinutes: 10, sessionCount: 1 },
    { date: `${YEAR}-03-02`, totalMinutes: 20, sessionCount: 1 },
    { date: `${YEAR}-03-03`, totalMinutes: 30, sessionCount: 1 },
    { date: `${YEAR}-03-04`, totalMinutes: 40, sessionCount: 1 },
  ]);

  renderPage();

  const top = await screen.findByLabelText(`${YEAR}-03-04 — 40 minutes, 1 session`);
  expect(top.className).toContain('bg-heat-4');
});

test('FR20: with zero sessions the grid still renders with a neutral message', async () => {
  renderPage();

  expect(await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` })).toBeInTheDocument();
  expect(screen.getByText(`No practice logged in ${YEAR} yet.`)).toBeInTheDocument();
});

test('a failed load shows an error and no misleading grid', async () => {
  mockedService.getHeatmap.mockRejectedValue(new Error('Failed to fetch heatmap'));

  renderPage();

  await waitFor(() => expect(screen.getByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load the heatmap."));
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
});

// #385 / #352: the year's failed load has a Retry that works.
test('Retry loads the heatmap again', async () => {
  mockedService.getHeatmap.mockRejectedValueOnce(new Error('500'));
  renderPage();
  await screen.findByText("Couldn't load the heatmap.");
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` })).toBeInTheDocument();
  expect(screen.queryByText("Couldn't load the heatmap.")).toBeNull();
});

test('arrow keys move the roving focus between day cells (NFR6)', async () => {
  renderPage();

  const grid = await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` });
  const firstCell = screen.getByLabelText(`${YEAR}-01-01 — no practice`);
  expect(firstCell).toHaveAttribute('tabindex', '0');

  act(() => firstCell.focus());
  fireEvent.keyDown(grid, { key: 'ArrowDown' });
  expect(screen.getByLabelText(`${YEAR}-01-02 — no practice`)).toHaveFocus();

  fireEvent.keyDown(grid, { key: 'ArrowRight' });
  expect(screen.getByLabelText(`${YEAR}-01-09 — no practice`)).toHaveFocus();

  fireEvent.keyDown(grid, { key: 'ArrowUp' });
  expect(screen.getByLabelText(`${YEAR}-01-08 — no practice`)).toHaveFocus();

  // APG: at an edge, focus does NOT move (no clamping into another row)
  const first = screen.getByLabelText(`${YEAR}-01-01 — no practice`);
  act(() => first.focus());
  fireEvent.keyDown(grid, { key: 'ArrowUp' });
  expect(first).toHaveFocus();
  fireEvent.keyDown(grid, { key: 'ArrowLeft' });
  expect(first).toHaveFocus();

  // Modifier chords (browser back…) are not hijacked
  fireEvent.keyDown(grid, { key: 'ArrowRight', altKey: true });
  expect(first).toHaveFocus();

  // End jumps to the last same-weekday cell of the year, Home back to the first
  let endIndex = 0;
  while (endIndex + 7 < DAYS_IN_YEAR) endIndex += 7;
  const endDate = buildYearGrid(YEAR).days[endIndex];
  fireEvent.keyDown(grid, { key: 'End' });
  expect(screen.getByLabelText(`${endDate} — no practice`)).toHaveFocus();
  fireEvent.keyDown(grid, { key: 'Home' });
  expect(first).toHaveFocus();
});

test('clicking an active day opens its detail with sessions, entries and an Edit link (FR16/AC4)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 40, sessionCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass', note: 'solid run',
      items: [{ uid: 'i1', sessionUid: 's1', label: 'Sweet Child', minutes: 40, note: 'at 30 BPM' }],
    },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 40 minutes, 1 session`));

  expect(mockedService.getAll).toHaveBeenCalledWith(`${YEAR}-03-10`);
  const panel = await screen.findByRole('list', { name: 'Day sessions' });
  expect(within(panel).getByText('Bass')).toBeInTheDocument();
  expect(within(panel).getByText('· 40 min')).toBeInTheDocument();
  expect(within(panel).getByText('solid run')).toBeInTheDocument();
  expect(within(panel).getByText(/Sweet Child/)).toBeInTheDocument();
  expect(within(panel).getByText(/at 30 BPM/)).toBeInTheDocument();

  const editLink = within(panel).getByRole('link', { name: `Edit session of ${YEAR}-03-10` });
  expect(editLink).toHaveAttribute('href', '/my-sessions?edit=s1');
});

test('#5: a day cell names its instruments instead of counting sessions', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 54, sessionCount: 2, instruments: ['Bass', 'Guitar'] },
    { date: `${YEAR}-03-11`, totalMinutes: 20, sessionCount: 1, instruments: ['Bass'], playCount: 2 },
  ]);

  renderPage();

  const cell = await screen.findByLabelText(`${YEAR}-03-10 — 54 minutes · Bass, Guitar`);
  expect(cell).toHaveAttribute('title', `${YEAR}-03-10 — 54 minutes · Bass, Guitar`);
  expect(screen.getByLabelText(`${YEAR}-03-11 — 20 minutes · Bass · 2 plays`)).toBeInTheDocument();
});

test('#5: the day-detail header shows the day total across instruments', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 54, sessionCount: 2, instruments: ['Bass', 'Guitar'] },
  ]);
  mockedService.getAll.mockResolvedValue([
    { uid: 's-bass', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [{ uid: 'b1', sessionUid: 's-bass', label: 'Autumn Leaves', minutes: 34 }] },
    { uid: 's-guitar', date: `${YEAR}-03-10`, instrumentType: 'Guitar', items: [{ uid: 'g1', sessionUid: 's-guitar', label: 'Money', minutes: 20 }] },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 54 minutes · Bass, Guitar`));

  const heading = await screen.findByRole('heading', { name: new RegExp(`^${YEAR}-03-10`) });
  await waitFor(() => expect(heading).toHaveTextContent('· 54 min'));
});

test('#5: the day-detail lists one block per instrument, alphabetical', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 30, sessionCount: 2 },
  ]);
  mockedService.getAll.mockResolvedValue([
    { uid: 's-guitar', date: `${YEAR}-03-10`, instrumentType: 'Guitar', items: [] },
    { uid: 's-bass', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [] },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 30 minutes, 2 sessions`));

  const panel = await screen.findByRole('list', { name: 'Day sessions' });
  const text = panel.textContent || '';
  expect(text.indexOf('Bass')).toBeLessThan(text.indexOf('Guitar'));
});

test('Story 5.5: the day-detail shows "Artist — Title" for a song entry', async () => {
  const SONG_UID = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child', artist: "Guns N' Roses" } as never,
  ]);
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 40, sessionCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass',
      items: [{ uid: 'i1', sessionUid: 's1', songUid: SONG_UID, label: 'Sweet Child', minutes: 15 }],
    },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 40 minutes, 1 session`));

  const panel = await screen.findByRole('list', { name: 'Day sessions' });
  // The artist is resolved from the live songlist (loaded on mount), so wait for it
  await waitFor(() => {
    const entry = within(panel).getByText('Sweet Child').closest('li')!;
    expect(entry.textContent).toMatch(/Guns N' Roses — Sweet Child/);
  });
  const entry = within(panel).getByText('Sweet Child').closest('li')!;
  expect(entry.textContent).not.toMatch(/Sweet Child — Guns N' Roses/);
});

function mockTopicDay() {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 10, sessionCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass',
      items: [{ uid: 'i1', sessionUid: 's1', topicUid: 't1', label: 'Penta', minutes: 10 }],
    },
  ]);
}

test('#16: the day-detail shows the live name of a renamed topic, linked to its row', async () => {
  mockTopicDay();
  mockedTopicService.getAll.mockResolvedValue([{ uid: 't1', name: 'Pentatonic scale' }]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 10 minutes, 1 session`));

  const panel = await screen.findByRole('list', { name: 'Day sessions' });
  // Topics load on mount, alongside the songlist: wait for the live name.
  const link = await within(panel).findByRole('link', { name: 'Pentatonic scale' });
  expect(link).toHaveAttribute('href', '/my-topics?edit=t1');
  expect(within(panel).queryByText('Penta')).not.toBeInTheDocument();
});

test('#16: a failed topics load falls back to the snapshot name', async () => {
  mockTopicDay();
  mockedTopicService.getAll.mockRejectedValue(new Error('down'));

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 10 minutes, 1 session`));

  const panel = await screen.findByRole('list', { name: 'Day sessions' });
  expect(await within(panel).findByRole('link', { name: 'Penta' })).toHaveAttribute('href', '/my-topics?edit=t1');
  await waitFor(() => expect(mockedTopicService.getAll).toHaveBeenCalled());
});

test('Enter on the focused cell opens the day detail (FR16, keyboard)', async () => {
  renderPage();

  const grid = await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` });
  const firstCell = screen.getByLabelText(`${YEAR}-01-01 — no practice`);
  act(() => firstCell.focus());
  fireEvent.keyDown(grid, { key: 'Enter' });

  expect(await screen.findByText(`No practice on ${YEAR}-01-01.`)).toBeInTheDocument();
});

test('Space on the focused cell opens the day detail (APG activation)', async () => {
  renderPage();

  const grid = await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` });
  const firstCell = screen.getByLabelText(`${YEAR}-01-01 — no practice`);
  act(() => firstCell.focus());
  fireEvent.keyDown(grid, { key: ' ' });

  expect(await screen.findByText(`No practice on ${YEAR}-01-01.`)).toBeInTheDocument();
});

test('an empty day shows a neutral state with a pre-dated log link (FR18/AC5)', async () => {
  renderPage();

  // Today is always a valid (non-future) empty day whatever the run date
  fireEvent.click(await screen.findByLabelText(`${TODAY} — no practice (today)`));

  expect(await screen.findByText(`No practice on ${TODAY}.`)).toBeInTheDocument();
  const logLink = screen.getByRole('link', { name: 'Log a session for this day' });
  expect(logLink).toHaveAttribute('href', `/my-sessions?date=${TODAY}`);
});

// Dec 31 is a strictly future day unless the suite runs on Dec 31 itself
const FUTURE_DAY = `${YEAR}-12-31`;
(TODAY === FUTURE_DAY ? test.skip : test)('a future empty day offers no dead-end log link', async () => {
  renderPage();

  fireEvent.click(await screen.findByLabelText(`${FUTURE_DAY} — no practice`));

  expect(await screen.findByText(`No practice on ${FUTURE_DAY}.`)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Log a session for this day' })).not.toBeInTheDocument();
});

test('activating the selected day again closes the panel (mouse and keyboard)', async () => {
  renderPage();

  // Mouse toggle
  const cell = await screen.findByLabelText(`${YEAR}-02-15 — no practice`);
  fireEvent.click(cell);
  expect(await screen.findByText(`No practice on ${YEAR}-02-15.`)).toBeInTheDocument();
  fireEvent.click(cell);
  expect(screen.queryByText(`No practice on ${YEAR}-02-15.`)).not.toBeInTheDocument();

  // Keyboard toggle (Enter twice on the same focused cell)
  const grid = screen.getByRole('grid', { name: `Practice heatmap ${YEAR}` });
  act(() => cell.focus());
  fireEvent.keyDown(grid, { key: 'Enter' });
  expect(await screen.findByText(`No practice on ${YEAR}-02-15.`)).toBeInTheDocument();
  fireEvent.keyDown(grid, { key: 'Enter' });
  expect(screen.queryByText(`No practice on ${YEAR}-02-15.`)).not.toBeInTheDocument();
});

test('year navigation reloads the grid and resets the selection (FR17)', async () => {
  renderPage();

  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — no practice`));
  await screen.findByText(`No practice on ${YEAR}-02-15.`);

  fireEvent.click(screen.getByRole('button', { name: 'Previous year' }));

  expect(await screen.findByRole('grid', { name: `Practice heatmap ${YEAR - 1}` })).toBeInTheDocument();
  expect(mockedService.getHeatmap).toHaveBeenLastCalledWith(YEAR - 1);
  expect(screen.queryByText(`No practice on ${YEAR}-02-15.`)).not.toBeInTheDocument();

  // Back to the current year — Next is then disabled (no future sessions)
  fireEvent.click(screen.getByRole('button', { name: 'Next year' }));
  expect(await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next year' })).toBeDisabled();
});

test('deleting a session from the day detail confirms, removes it and refreshes the grid', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 40, sessionCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [] },
  ]);
  mockedService.remove.mockResolvedValue(undefined);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 40 minutes, 1 session`));
  fireEvent.click(await screen.findByRole('button', { name: `Delete session of ${YEAR}-03-10` }));

  expect(screen.getByText(`Are you sure you want to delete the session of ${YEAR}-03-10 (Bass)?`)).toBeInTheDocument();
  const heatmapCallsBefore = mockedService.getHeatmap.mock.calls.length;
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  // #379: the window closes once the delete went through (as on Sessions); session gone, the
  // success said, grid refetched
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(mockedService.remove).toHaveBeenCalledWith('s1');
  expect(await screen.findByText(`No practice on ${YEAR}-03-10.`)).toBeInTheDocument();
  expect(screen.getByRole('status', { name: 'Notification' })).toHaveTextContent('Session deleted.');
  await waitFor(() => {
    expect(mockedService.getHeatmap.mock.calls.length).toBeGreaterThan(heatmapCallsBefore);
  });
});

test('deleting a session refreshes the Played list (its cascaded plays disappear without a reload)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 0, sessionCount: 1, playCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Guitar',
      items: [{ uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child', minutes: null }],
    },
  ]);
  // A play on a DIFFERENT instrument is shown under Played (not deduped);
  // after the session delete cascades... here we model that the day has no
  // plays left, so the Played block must vanish without a reload
  mockedService.getDayPlays
    .mockResolvedValueOnce([
      { uid: 'p1', songUid: 'song-2', title: 'Money', instrumentType: 'Bass', playedAt: `${YEAR}-03-10T12:00:00.000Z` },
    ])
    .mockResolvedValue([]); // the refetch after delete: cascade emptied the day
  mockedService.remove.mockResolvedValue(undefined);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 0 minutes, 1 session, 1 play`));
  // The Played block is there before the delete
  expect(await screen.findByText('Money')).toBeInTheDocument();

  fireEvent.click(await screen.findByRole('button', { name: `Delete session of ${YEAR}-03-10` }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  // After the delete, the Played list is refetched and reflects the cascade —
  // no manual reload needed
  await waitFor(() => {
    expect(mockedService.getDayPlays).toHaveBeenCalledTimes(2);
  });
  await waitFor(() => {
    expect(screen.queryByText('Money')).not.toBeInTheDocument();
  });
});

test('cancelling the day-detail delete keeps the session', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: `${YEAR}-02-15`, instrumentType: 'Bass', items: [] },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — no practice`));
  fireEvent.click(await screen.findByRole('button', { name: `Delete session of ${YEAR}-02-15` }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

  expect(mockedService.remove).not.toHaveBeenCalled();
  expect(within(screen.getByRole('list', { name: 'Day sessions' })).getByText('Bass')).toBeInTheDocument();
});

// #379 / #352: as on Sessions, the failure shows in the window, which stays open.
test('a failed deletion shows its error in the window, which stays open, and keeps the session listed', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 40, sessionCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [] },
  ]);
  mockedService.remove.mockRejectedValue(new Error('Failed to delete session'));

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 40 minutes, 1 session`));
  fireEvent.click(await screen.findByRole('button', { name: `Delete session of ${YEAR}-03-10` }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the session.");
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  // The session is NOT removed from the panel on failure
  expect(within(screen.getByRole('list', { name: 'Day sessions' })).getByText('Bass')).toBeInTheDocument();
});

// #385 review: the plays loaded (even none) — only the sessions are missing, so it says so.
test('failed sessions with plays loaded but empty name the sessions', async () => {
  mockedService.getAll.mockRejectedValue(new Error('Failed to fetch sessions'));
  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — no practice`));
  await waitFor(() => expect(screen.getByRole('alert', { name: 'Day loading error' })).toHaveTextContent("Couldn't load this day's sessions."));
});

// #385: a failed year keeps the arrows, and another year never shows the old grid (guards changeYear's reset).
test('after a failed year, the arrows still work and no other year\'s grid shows', async () => {
  renderPage();
  await screen.findByRole('grid', { name: `Practice heatmap ${YEAR}` });
  let finish: (days: never[]) => void = () => {};
  mockedService.getHeatmap.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Previous year' }));
  // Loading the previous year: the current year's grid is gone at once, never under the new label.
  expect(screen.queryByRole('grid')).toBeNull();
  await act(async () => { finish([]); });
  expect(await screen.findByRole('grid', { name: `Practice heatmap ${YEAR - 1}` })).toBeInTheDocument();

  mockedService.getHeatmap.mockRejectedValueOnce(new Error('500'));
  fireEvent.click(screen.getByRole('button', { name: 'Next year' }));
  await waitFor(() => expect(screen.getByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load the heatmap."));
  expect(screen.getByRole('button', { name: 'Previous year' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Previous year' }));
  expect(await screen.findByRole('grid', { name: `Practice heatmap ${YEAR - 1}` })).toBeInTheDocument();
});

test('a failed day detail shows an error, not misleading content', async () => {
  mockedService.getAll.mockRejectedValue(new Error('Failed to fetch sessions'));
  mockedService.getDayPlays.mockRejectedValue(new Error('Failed to fetch plays'));

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — no practice`));

  await waitFor(() => expect(screen.getByRole('alert', { name: 'Day loading error' })).toHaveTextContent("Couldn't load this day."));
  expect(screen.queryByText(`No practice on ${YEAR}-02-15.`)).not.toBeInTheDocument();
});

test('a play-only day lights up with a played label and lists its plays (FR22/AC1/AC4)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-02-15`, totalMinutes: 0, sessionCount: 0, playCount: 2 },
  ]);
  mockedService.getDayPlays.mockResolvedValue([
    { uid: 'p1', songUid: 'song-1', title: 'Sweet Child', instrumentType: 'Guitar', playedAt: `${YEAR}-02-15T09:00:00.000Z` },
    { uid: 'p2', songUid: 'song-2', title: 'Money', instrumentType: null, playedAt: `${YEAR}-02-15T20:00:00.000Z` },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — played (2 plays)`));

  expect(mockedService.getDayPlays).toHaveBeenCalledWith(`${YEAR}-02-15`);
  const plays = await screen.findByRole('list', { name: 'Day plays' });
  expect(within(plays).getByText('Sweet Child')).toBeInTheDocument();
  expect(within(plays).getByText('Money')).toBeInTheDocument();
  expect(within(plays).getByText(/Guitar/)).toBeInTheDocument();
  // Plays are presence, not sessions: marked "Played", no duration, no actions
  expect(within(plays).getAllByText(/Played/)).toHaveLength(2);
  expect(within(plays).queryByText(/min/)).not.toBeInTheDocument();
  expect(within(plays).queryByRole('button')).not.toBeInTheDocument();
  expect(within(plays).queryByRole('link')).not.toBeInTheDocument();
  // Not an empty day — and logging a real session remains offered
  expect(screen.queryByText(`No practice on ${YEAR}-02-15.`)).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Log a session for this day' })).toBeInTheDocument();
});

// #233: a play names its song artist first, like everywhere else.
test('a day play shows the artist before the title', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-02-15`, totalMinutes: 0, sessionCount: 0, playCount: 2 },
  ]);
  mockedService.getDayPlays.mockResolvedValue([
    { uid: 'p1', songUid: 'song-1', title: 'Sweet Child', artist: "Guns N' Roses", instrumentType: 'Guitar', playedAt: `${YEAR}-02-15T09:00:00.000Z` },
    { uid: 'p2', songUid: 'song-2', title: 'Money', artist: null, instrumentType: null, playedAt: `${YEAR}-02-15T20:00:00.000Z` },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — played (2 plays)`));
  const plays = await screen.findByRole('list', { name: 'Day plays' });
  const [first, second] = within(plays).getAllByRole('listitem');
  // The instrument takes · so artist, title and instrument stay apart (#233 review).
  expect(first.textContent).toBe("Guns N' Roses — Sweet Child · Guitar · Played");
  expect(second.textContent).toBe('Money · Played');
});

test('a mixed day shows sessions AND plays, with both in the cell label (FR22/AC2)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 40, sessionCount: 1, playCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [] },
  ]);
  mockedService.getDayPlays.mockResolvedValue([
    { uid: 'p1', songUid: 'song-1', title: 'Money', instrumentType: null, playedAt: `${YEAR}-03-10T09:00:00.000Z` },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 40 minutes, 1 session, 1 play`));

  const sessions = await screen.findByRole('list', { name: 'Day sessions' });
  expect(within(sessions).getByText('Bass')).toBeInTheDocument();
  const plays = await screen.findByRole('list', { name: 'Day plays' });
  expect(within(plays).getByText('Money')).toBeInTheDocument();
  // A day with a real session does not offer the empty-day log link
  expect(screen.queryByRole('link', { name: 'Log a session for this day' })).not.toBeInTheDocument();
});

test('a failed plays fetch keeps the sessions and says so (partial failure)', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [] },
  ]);
  mockedService.getDayPlays.mockRejectedValue(new Error('Failed to fetch plays'));

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — no practice`));

  await waitFor(() => expect(screen.getByRole('alert', { name: 'Day loading error' })).toHaveTextContent("Couldn't load this day's plays."));
  expect(within(screen.getByRole('list', { name: 'Day sessions' })).getByText('Bass')).toBeInTheDocument();
});

// #385 / #352: one Retry reloads the whole day.
test("the day's Retry loads it again", async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Bass', items: [] },
  ]);
  mockedService.getDayPlays.mockRejectedValueOnce(new Error('Failed to fetch plays'));

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — no practice`));
  await waitFor(() => expect(screen.getByRole('alert', { name: 'Day loading error' })).toHaveTextContent("Couldn't load this day's plays."));

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.getByRole('alert', { name: 'Day loading error' })).toBeEmptyDOMElement());
  expect(mockedService.getDayPlays).toHaveBeenCalledTimes(2);
  expect(within(await screen.findByRole('list', { name: 'Day sessions' })).getByText('Bass')).toBeInTheDocument();
});

test('a song shown as a session entry is not also re-listed under Played (4.1 dedup)', async () => {
  mockedService.getHeatmap.mockResolvedValue([
    { date: `${YEAR}-03-10`, totalMinutes: 0, sessionCount: 1, playCount: 1 },
  ]);
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1', date: `${YEAR}-03-10`, instrumentType: 'Guitar',
      items: [{ uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child', minutes: null }],
    },
  ]);
  // Three plays that day: (p1) the song already in the GUITAR session → hidden;
  // (p2) a different song on Bass → shown; (p3) the SAME song but on BASS, which
  // the session does not cover → must still show (instrument-aware dedup)
  mockedService.getDayPlays.mockResolvedValue([
    { uid: 'p1', songUid: 'song-1', title: 'Sweet Child', instrumentType: 'Guitar', playedAt: `${YEAR}-03-10T12:00:00.000Z` },
    { uid: 'p2', songUid: 'song-2', title: 'Money', instrumentType: 'Bass', playedAt: `${YEAR}-03-10T12:00:00.000Z` },
    { uid: 'p3', songUid: 'song-1', title: 'Sweet Child', instrumentType: 'Bass', playedAt: `${YEAR}-03-10T13:00:00.000Z` },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — 0 minutes, 1 session, 1 play`));

  // The Guitar session entry shows Sweet Child; the Guitar play must not repeat
  // it, but the Bass play of the same song is genuine history and stays
  await screen.findByRole('list', { name: 'Day sessions' });
  const plays = await screen.findByRole('list', { name: 'Day plays' });
  expect(within(plays).getByText('Money')).toBeInTheDocument();
  // Sweet Child appears once under Played — the Bass play, not the Guitar one
  expect(within(plays).getAllByText('Sweet Child')).toHaveLength(1);
  // Two Bass plays survive (Money + the Bass Sweet Child); the Guitar play is gone
  expect(within(plays).getAllByText(/Bass/)).toHaveLength(2);
});

test('a failed sessions fetch keeps the loaded plays and says so (the other partial failure)', async () => {
  mockedService.getAll.mockRejectedValue(new Error('Failed to fetch sessions'));
  mockedService.getDayPlays.mockResolvedValue([
    { uid: 'p1', songUid: 'song-1', title: 'Money', instrumentType: null, playedAt: `${YEAR}-03-10T09:00:00.000Z` },
  ]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-03-10 — no practice`));

  await waitFor(() => expect(screen.getByRole('alert', { name: 'Day loading error' })).toHaveTextContent("Couldn't load this day's sessions."));
  expect(within(screen.getByRole('list', { name: 'Day plays' })).getByText('Money')).toBeInTheDocument();
});

test('a slow plays response for a previous day never paints the newly selected day', async () => {
  let resolveSlowPlays!: (plays: { uid: string; songUid: string; title: string; instrumentType: null; playedAt: string }[]) => void;
  // Day A's plays hang; day B's resolve instantly
  mockedService.getDayPlays
    .mockImplementationOnce(() => new Promise(resolve => { resolveSlowPlays = resolve; }))
    .mockResolvedValue([]);

  renderPage();
  fireEvent.click(await screen.findByLabelText(`${YEAR}-02-15 — no practice`));
  fireEvent.click(screen.getByLabelText(`${YEAR}-02-16 — no practice`));
  expect(await screen.findByText(`No practice on ${YEAR}-02-16.`)).toBeInTheDocument();

  // Day A's plays land AFTER day B was selected — they must be dropped
  await act(async () => {
    resolveSlowPlays([
      { uid: 'p1', songUid: 'song-1', title: 'Ghost Song', instrumentType: null, playedAt: `${YEAR}-02-15T09:00:00.000Z` },
    ]);
  });
  expect(screen.queryByText('Ghost Song')).not.toBeInTheDocument();
  expect(screen.getByText(`No practice on ${YEAR}-02-16.`)).toBeInTheDocument();
});

import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import MySessionsPage from '../pages/MySessionsPage';
import { chooseOption } from '../test/chooseOption';
import { digitsOnly } from '../utils/digitsOnly';
import { practiceSessionService, SessionMergeRequiredError, type PracticeSession } from '../services/practiceSessionService';

jest.mock('../services/practiceSessionService', () => ({
  // Keep the real pure helpers (e.g. sumSessionMinutes); only the API object is mocked
  ...jest.requireActual('../services/practiceSessionService'),
  practiceSessionService: {
    create: jest.fn(),
    getAll: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  },
}));

jest.mock('../services/songService', () => ({
  songService: {
    getAllSongs: jest.fn(),
  },
}));

jest.mock('../services/topicService', () => {
  // Self-contained so the component and this test share one class identity for
  // `instanceof TopicConflictError` (a module-level mock can't reference outer scope).
  class TopicConflictError extends Error {
    existingTopic?: import('../services/topicService').Topic;
    constructor(existingTopic?: import('../services/topicService').Topic) {
      super('Topic already exists');
      this.name = 'TopicConflictError';
      this.existingTopic = existingTopic;
    }
  }
  return {
    TopicConflictError,
    topicService: {
      getAll: jest.fn(),
      create: jest.fn(),
    },
  };
});

jest.mock('../services/artistAliasService', () => ({
  artistAliasService: {
    list: jest.fn(),
  },
}));

import { songService } from '../services/songService';
import { artistAliasService } from '../services/artistAliasService';
import { topicService, TopicConflictError } from '../services/topicService';
import { ROUTER_FUTURE } from '../routerFuture';
import { ToastProvider } from '../contexts/ToastProvider';

const mockedService = practiceSessionService as jest.Mocked<typeof practiceSessionService>;
const mockedSongService = songService as jest.Mocked<typeof songService>;
const mockedTopicService = topicService as jest.Mocked<typeof topicService>;
const mockedAliasService = artistAliasService as jest.Mocked<typeof artistAliasService>;

const SONG_UID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TOPIC_UID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

// Same local-date logic as the page (FR19: local day, not UTC)
function todayLocalDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The entry pickers are the <Combobox> brick (#313): driven like a user would (user-event).
let user: UserEvent;
// The console.error silencing of the failure tests must not leak, even when one fails.
afterEach(() => { jest.restoreAllMocks(); });

beforeEach(() => {
  user = userEvent.setup();
  jest.clearAllMocks();
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child' } as never,
  ]);
  mockedTopicService.getAll.mockResolvedValue([
    { uid: TOPIC_UID, name: 'Pentatonic scale' },
  ]);
  mockedService.getAll.mockResolvedValue([]);
  mockedAliasService.list.mockResolvedValue([]);
});

// The combobox shows suggestions on focus; picking means clicking the option in
// the open listbox (default fixture: SONG_UID -> "Sweet Child", TOPIC_UID ->
// "Pentatonic scale").
const REF_LABELS: Record<string, string> = {
  [`song:${SONG_UID}`]: 'Sweet Child',
  [`topic:${TOPIC_UID}`]: 'Pentatonic scale',
};

// Replace an entry picker's text, as typed.
async function retype(input: HTMLElement, text: string) {
  await user.clear(input);
  if (text) await user.type(input, text);
}

// #395: an entry is added by picking it in the search under the entries.
async function addEntry(index: number, ref: string, minutes?: string) {
  const search = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(search);
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  await user.click(within(listbox).getAllByRole('option', { name: REF_LABELS[ref] })[0]);
  await user.click(document.body);
  if (minutes !== undefined) {
    fireEvent.change(screen.getByLabelText(`Entry ${index} minutes`), { target: { value: minutes } });
  }
}

// #395: entries are added from one search under them, and shown as cards.
async function openEntrySearch() {
  const search = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(search);
  return { search, listbox: await screen.findByRole('listbox', { name: 'Songs and topics' }) };
}

test('#395: picking in "Add a song or topic" adds an entry card, minutes pre-filled, search emptied and kept', async () => {
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child', artist: "Guns N' Roses", durationSeconds: 356 } as never,
  ]);
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');
  expect(screen.queryByRole('button', { name: 'Add entry' })).not.toBeInTheDocument();

  const { search, listbox } = await openEntrySearch();
  await user.type(search, 'swe');
  await user.click(within(listbox).getByRole('option', { name: "Guns N' Roses — Sweet Child" }));

  const entries = screen.getByRole('list', { name: 'Entries' });
  expect(within(entries).getByText("Guns N' Roses — Sweet Child")).toBeInTheDocument();
  expect(within(entries).getByLabelText('Entry 1 minutes')).toHaveValue(6);
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
});

test('#395: a song or topic already in the session is not offered again', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');

  const first = await openEntrySearch();
  await user.click(within(first.listbox).getByRole('option', { name: 'Sweet Child' }));
  await user.keyboard('{Escape}');
  await user.click(document.body);

  const { listbox } = await openEntrySearch();
  expect(within(listbox).queryByRole('option', { name: 'Sweet Child' })).not.toBeInTheDocument();
  expect(within(listbox).getByRole('option', { name: 'Pentatonic scale' })).toBeInTheDocument();
});

test('#395: the entries total sits in the Entries title, nothing while no entry has minutes', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');
  const entries = () => screen.getByRole('group', { name: /^Entries/ });
  expect(screen.queryByLabelText('Total minutes')).not.toBeInTheDocument();
  expect(entries()).toHaveAccessibleName('Entries');

  await addEntry(1, `song:${SONG_UID}`, '15');
  await addEntry(2, `topic:${TOPIC_UID}`, '25');
  expect(entries()).toHaveAccessibleName('Entries · 40 min');
});

test('#395: the form reads Date, Instrument, Entries, Note, then Log session', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');
  const inOrder = [
    screen.getByLabelText('Date'),
    screen.getByRole('combobox', { name: 'Instrument' }),
    screen.getByRole('combobox', { name: 'Add a song or topic' }),
    screen.getByLabelText('Note'),
    screen.getByRole('button', { name: 'Log session' }),
  ];
  inOrder.slice(1).forEach((element, i) => {
    expect(inOrder[i].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

test('#395: with the keyboard, Tab goes from the minutes of an entry to its ✕, then to the search', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');
  await addEntry(1, `song:${SONG_UID}`);

  await user.click(screen.getByLabelText('Entry 1 minutes'));
  await user.tab();
  expect(screen.getByRole('button', { name: 'Remove entry 1' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('combobox', { name: 'Add a song or topic' })).toHaveFocus();
});

test('renders a labelled form with today (local) pre-filled and future dates blocked', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.'); // the page has finished loading

  const dateInput = screen.getByLabelText('Date');
  expect(dateInput).toHaveValue(todayLocalDate());
  expect(dateInput).toHaveAttribute('max', todayLocalDate());
  expect(screen.getByLabelText('Instrument')).toBeInTheDocument();
  // Epic 8: no editable Duration field anymore — a read-only Total is shown.
  expect(screen.queryByLabelText('Duration')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Note')).toBeInTheDocument();
});

test('submit is disabled until an instrument is selected', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.'); // the page has finished loading

  const submit = screen.getByRole('button', { name: 'Log session' });
  expect(submit).toBeDisabled();

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  expect(submit).not.toBeDisabled();
});

test('submitting sends the payload (no durationMinutes) and shows a confirmation toast', async () => {
  const created: PracticeSession = {
    uid: 's1',
    date: todayLocalDate(),
    instrumentType: 'Bass',
    note: 'bridge still rough',
  };
  mockedService.create.mockResolvedValue(created);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'bridge still rough' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  await waitFor(() => {
    // Epic 8: the payload no longer carries durationMinutes
    expect(mockedService.create).toHaveBeenCalledWith({
      date: todayLocalDate(),
      instrumentType: 'Bass',
      note: 'bridge still rough',
      items: undefined,
    });
  });
  expect(await screen.findByText('Session logged.')).toBeInTheDocument();
});

test('after success, note resets but date and instrument are kept', async () => {
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Bass' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'quick run' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  await screen.findByText('Session logged.');

  expect(screen.getByLabelText('Note')).toHaveValue('');
  expect(screen.getByLabelText('Date')).toHaveValue(todayLocalDate());
  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Bass');
});

test('the read-only Total reflects the sum of the entries minutes', async () => {
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Bass' });
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  await addEntry(1, `song:${SONG_UID}`, '50');

  // The Total is derived, never typed — it shows the entries' sum
  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 50 min');

  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));
  await waitFor(() => {
    expect(mockedService.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [expect.objectContaining({ songUid: SONG_UID, minutes: 50 })] })
    );
    // No durationMinutes key in the payload
    expect(mockedService.create.mock.calls[0][0]).not.toHaveProperty('durationMinutes');
  });
});

test('a session without duration or note is valid (only date + instrument required)', async () => {
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Guitar' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  await waitFor(() => {
    expect(mockedService.create).toHaveBeenCalledWith({
      date: todayLocalDate(),
      instrumentType: 'Guitar',
      note: undefined,
      items: undefined,
    });
  });
});

// #377: in the New session card, above its button — not in a banner at the top of the page.
test('a failed Log session shows its error in the form, by the button', async () => {
  mockedService.create.mockRejectedValue(new Error('Failed to create session'));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  const error = (await screen.findByText("Couldn't log the session. Try again.")).closest('[role="alert"]');
  expect(error).not.toBeNull();
  expect(error!.closest('form')).toContainElement(screen.getByRole('button', { name: 'Log session' }));
});

// #377 review: a network failure is not a server message; the browser's own text never shows.
test('a network failure on Log session shows our message, not "Failed to fetch"', async () => {
  mockedService.create.mockRejectedValue(new TypeError('Failed to fetch'));
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));
  expect(await screen.findByText("Couldn't log the session. Try again.")).toBeInTheDocument();
  expect(screen.queryByText('Failed to fetch')).toBeNull();
});

test('a successful Log session after a failure leaves no old error', async () => {
  mockedService.create
    .mockRejectedValueOnce(new Error('Failed to create session'))
    .mockResolvedValueOnce({ uid: 's1', date: todayLocalDate(), instrumentType: 'Bass' } as never);
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));
  await screen.findByText("Couldn't log the session. Try again.");
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));
  expect(await screen.findByText('Session logged.')).toBeInTheDocument();
  expect(screen.queryByText("Couldn't log the session. Try again.")).toBeNull();
});

test('surfaces specific server validation messages (e.g. clock-skewed client)', async () => {
  mockedService.create.mockRejectedValue(new Error('Date cannot be in the future'));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  // A specific server message is shown as is.
  expect(await screen.findByText('Date cannot be in the future')).toBeInTheDocument();
});

test('blocks future dates client-side without calling the API', async () => {
  const tomorrow = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: tomorrow } });
  // Bypass native constraint validation (max attr): the JS guard is the
  // backstop for platforms where the browser does not enforce it
  fireEvent.submit(screen.getByLabelText('Date').closest('form')!);

  expect(await screen.findByText("The date can't be in the future.")).toBeInTheDocument();
  expect(mockedService.create).not.toHaveBeenCalled();
});


test('the toast live region is mounted before any submission', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.'); // the page has finished loading

  const toast = screen.getByRole('status', { name: 'Notification' });
  expect(toast).toBeInTheDocument();
  expect(toast).toBeEmptyDOMElement();
});

test('Add entry shows a combobox with grouped Songs and Topics suggestions', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);


  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  expect(within(listbox).getByRole('group', { name: 'Songs' })).toBeInTheDocument();
  expect(within(listbox).getByRole('group', { name: 'Topics' })).toBeInTheDocument();
  expect(within(listbox).getByRole('option', { name: 'Sweet Child' })).toBeInTheDocument();
  expect(within(listbox).getByRole('option', { name: 'Pentatonic scale' })).toBeInTheDocument();
});

// #394: a session has one note, its own; an entry has none (no field, nothing sent)
test('submitting with entries sends decoded song/topic items, without an entry note', async () => {
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Bass' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  await addEntry(1, `song:${SONG_UID}`, '15');
  expect(screen.queryByLabelText('Entry 1 note')).not.toBeInTheDocument();
  await addEntry(2, `topic:${TOPIC_UID}`, '25');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  await waitFor(() => expect(mockedService.create).toHaveBeenCalled());
  const { items } = mockedService.create.mock.calls[0][0];
  expect(items).toEqual([{ songUid: SONG_UID, minutes: 15 }, { topicUid: TOPIC_UID, minutes: 25 }]);
  items?.forEach(item => expect(item).not.toHaveProperty('note'));
});

test('FR13 (Epic 8): the read-only Total is the sum when every entry has minutes', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await addEntry(1, `song:${SONG_UID}`, '15');
  await addEntry(2, `topic:${TOPIC_UID}`, '25');

  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 40 min');
});

test('FR13 (Epic 8): the Total counts a partial sum (entries without minutes = 0)', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await addEntry(1, `song:${SONG_UID}`, '15');
  await addEntry(2, `topic:${TOPIC_UID}`); // no minutes — counts as 0

  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 15 min');
});

test('8.1: selecting a song with a duration pre-fills the entry minutes (rounded)', async () => {
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child', durationSeconds: 240 } as never, // 4:00 → 4 min
  ]);
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await addEntry(1, `song:${SONG_UID}`); // no manual minutes

  expect(screen.getByLabelText('Entry 1 minutes')).toHaveValue(4);
});

test('8.1: a pre-filled minutes value stays editable (user edit wins)', async () => {
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child', durationSeconds: 240 } as never, // pre-fills to 4
  ]);
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await addEntry(1, `song:${SONG_UID}`);
  const minutes = screen.getByLabelText('Entry 1 minutes');
  expect(minutes).toHaveValue(4); // pre-filled

  fireEvent.change(minutes, { target: { value: '7' } }); // user edits it
  expect(minutes).toHaveValue(7); // edit wins
});

test('8.1: a song without a duration leaves the minutes empty', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>); // default fixture: SONG_UID has no durationSeconds
  await addEntry(1, `song:${SONG_UID}`);
  expect(screen.getByLabelText('Entry 1 minutes')).toHaveValue(null);
});

test('8.1: selecting a topic does not pre-fill minutes', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await addEntry(1, `topic:${TOPIC_UID}`);
  expect(screen.getByLabelText('Entry 1 minutes')).toHaveValue(null);
});

const FREE_UID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

test('8.2: the Free practice system topic is pinned to the top of the Topics group', async () => {
  // Returned AFTER the user topic, yet it must be pinned first in the group
  mockedTopicService.getAll.mockResolvedValue([
    { uid: TOPIC_UID, name: 'Pentatonic scale' },
    { uid: FREE_UID, name: 'Free practice', isSystem: true },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await user.click(await screen.findByRole('combobox', { name: 'Add a song or topic' }));
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const topicsGroup = within(listbox).getByRole('group', { name: 'Topics' });
  const options = within(topicsGroup).getAllByRole('option').map(o => o.textContent);

  expect(options[0]).toBe('Free practice');
  expect(options).toEqual(['Free practice', 'Pentatonic scale']);
});

test('8.2: search still surfaces the Free practice topic (matches "free")', async () => {
  mockedTopicService.getAll.mockResolvedValue([
    { uid: TOPIC_UID, name: 'Pentatonic scale' },
    { uid: FREE_UID, name: 'Free practice', isSystem: true },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });

  await retype(input, 'free');
  // AC4: the system topic stays searchable like any other (same filterOptions)
  expect(within(listbox).getByRole('option', { name: 'Free practice' })).toBeInTheDocument();
});

test('8.2: typing an unknown name offers "Create topic", which creates and selects it', async () => {
  mockedTopicService.create.mockResolvedValue({ uid: 'new-topic-uid', name: 'Sweep picking', isSystem: false });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  await retype(input, 'Sweep picking');

  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const createGroup = within(listbox).getByRole('group', { name: 'Create' });
  await user.click(within(createGroup).getByRole('option', { name: 'Create topic "Sweep picking"' }));

  await waitFor(() => {
    expect(mockedTopicService.create).toHaveBeenCalledWith({ name: 'Sweep picking' });
  });
  // The created topic is added to state and becomes an entry card
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Sweep picking')).toBeInTheDocument());
});

// #372: a topic created from the field shows in it, selected, once created: typing replaces it.
test('8.2: after creating a topic, the search is empty and keeps the cursor for the next entry', async () => {
  mockedTopicService.create.mockResolvedValue({ uid: 'new-topic-uid', name: 'Sweep picking', isSystem: false });
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' }) as HTMLInputElement;
  await user.click(input);
  await user.keyboard('Sweep picking');
  await user.click(within(screen.getByRole('listbox', { name: 'Songs and topics' })).getByRole('option', { name: 'Create topic "Sweep picking"' }));
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Sweep picking')).toBeInTheDocument());
  expect(input).toHaveValue('');
  expect(input).toHaveFocus();
});

test('8.2: no "Create topic" option for a name that already matches a topic exactly', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>); // default fixture: "Pentatonic scale"
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });

  // Case/accent-insensitive exact match → no Create offered
  await retype(input, 'pentatonic scale');
  expect(within(listbox).queryByRole('group', { name: 'Create' })).not.toBeInTheDocument();
});

test('8.2: a 409 on create selects the server-resolved existing topic (AC10)', async () => {
  // The client offered Create, but the server already has the topic (its unaccent
  // folding outruns the client) → 409 carrying the canonical topic. We select it
  // directly — no topics reload, no error toast.
  mockedTopicService.create.mockRejectedValue(
    new TopicConflictError({ uid: 'server-uid', name: 'Sweep picking', isSystem: false }),
  );

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  await retype(input, 'Sweep picking');

  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const createGroup = within(listbox).getByRole('group', { name: 'Create' });
  await user.click(within(createGroup).getByRole('option', { name: 'Create topic "Sweep picking"' }));

  await waitFor(() => expect(mockedTopicService.create).toHaveBeenCalled());
  // Selected directly from the error payload — getAll fired only on initial load.
  expect(mockedTopicService.getAll).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Sweep picking')).toBeInTheDocument());
  expect(screen.queryByText("Couldn't create the topic.")).not.toBeInTheDocument();
});

// #377: a failed Create topic is a red error toast that stays (#352), not a grey toast.
test('a failed Create topic shows the error toast, and the entry stays empty for a retry', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockedTopicService.create.mockRejectedValue(new Error('500'));
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  await retype(input, 'Sweep picking');
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  await user.click(within(within(listbox).getByRole('group', { name: 'Create' })).getByRole('option', { name: 'Create topic "Sweep picking"' }));

  const message = await screen.findByText("Couldn't create the topic.");
  expect(message.closest('[role="alert"]')).not.toBeNull();
  expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
});

test('8.2: a 409 without a resolved topic falls back to reloading the topics (AC10)', async () => {
  // Older path: the server could not resolve the row → reload and fold-match.
  mockedTopicService.create.mockRejectedValue(new TopicConflictError());
  mockedTopicService.getAll
    .mockResolvedValueOnce([]) // initial page load: no topics yet
    .mockResolvedValueOnce([{ uid: 'server-uid', name: 'Sweep picking' }]); // reload after 409

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  await retype(input, 'Sweep picking');

  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const createGroup = within(listbox).getByRole('group', { name: 'Create' });
  await user.click(within(createGroup).getByRole('option', { name: 'Create topic "Sweep picking"' }));

  await waitFor(() => expect(mockedTopicService.create).toHaveBeenCalled());
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Sweep picking')).toBeInTheDocument());
  expect(screen.queryByText("Couldn't create the topic.")).not.toBeInTheDocument();
});

test('8.2: selecting the Free practice topic does not pre-fill minutes (8.1 preserved)', async () => {
  mockedTopicService.getAll.mockResolvedValue([
    { uid: FREE_UID, name: 'Free practice', isSystem: true },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await user.click(await screen.findByRole('combobox', { name: 'Add a song or topic' }));
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  await user.click(within(listbox).getByRole('option', { name: 'Free practice' }));

  expect(screen.getByLabelText('Entry 1 minutes')).toHaveValue(null);
});

test('Remove entry deletes the row', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.'); // the page has finished loading

  await addEntry(1, `song:${SONG_UID}`);
  await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));

  expect(screen.queryByLabelText('Entry 1 minutes')).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Entries' })).not.toBeInTheDocument();
});

test('FR13 (Epic 8): the Total shows the raw entries sum even above 1440 (no cap)', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await addEntry(1, `song:${SONG_UID}`, '800');
  await addEntry(2, `topic:${TOPIC_UID}`, '800');

  // The total is purely derived now — it is not auto-applied to a field, so the
  // old "out of 1..1440 range → leave the field free" rule no longer applies.
  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 1600 min');
});

test('the history lists sessions with date, instrument, the entries-sum minutes, notes and entries', async () => {
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1',
      date: '2026-06-05',
      instrumentType: 'Bass',
      note: 'great session',
      items: [
        { uid: 'i1', sessionUid: 's1', label: 'Sweet Child', minutes: 15 },
        { uid: 'i2', sessionUid: 's1', label: 'Pentatonic scale', minutes: 25 },
      ],
    },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  const history = await screen.findByRole('list', { name: 'Session history' });
  expect(within(history).getByText('2026-06-05')).toBeInTheDocument();
  expect(within(history).getByText('Bass')).toBeInTheDocument();
  // 15 + 25 = 40, summed from the entries (no stored durationMinutes): once as
  // the day total, once as the instrument block total
  expect(within(history).getAllByText('· 40 min')).toHaveLength(2);
  expect(within(history).getByText('great session')).toBeInTheDocument();
  expect(within(history).getByText(/Sweet Child/)).toBeInTheDocument();
  expect(within(history).getByText(/played during 15 minutes/)).toBeInTheDocument();
  expect(within(history).getByText(/Pentatonic scale/)).toBeInTheDocument();
});

test('#16: the history shows the live name of a renamed topic, linked to its row', async () => {
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1',
      date: '2026-06-05',
      instrumentType: 'Bass',
      items: [{ uid: 'i1', sessionUid: 's1', topicUid: TOPIC_UID, label: 'Penta', minutes: 25 }],
    },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  const history = await screen.findByRole('list', { name: 'Session history' });
  const link = await within(history).findByRole('link', { name: 'Pentatonic scale' });
  expect(link).toHaveAttribute('href', `/my-topics?edit=${TOPIC_UID}`);
  expect(within(history).queryByText('Penta')).not.toBeInTheDocument();
});

test('the history shows "Artist — Title", resolved from the songlist', async () => {
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child', artist: "Guns N' Roses" } as never,
  ]);
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1',
      date: '2026-06-05',
      instrumentType: 'Bass',
      items: [
        // songUid drives the artist lookup; the topic item has no artist
        { uid: 'i1', sessionUid: 's1', songUid: SONG_UID, label: 'Sweet Child', minutes: 15 },
        { uid: 'i2', sessionUid: 's1', topicUid: TOPIC_UID, label: 'Pentatonic scale', minutes: 25 },
      ],
    },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  const history = await screen.findByRole('list', { name: 'Session history' });
  // Story 5.5: the song entry reads "Artist — Title" — artist first, hyphen separator
  const songEntry = within(history).getByText('Sweet Child').closest('li')!;
  expect(songEntry.textContent).toMatch(/Guns N' Roses — Sweet Child/);
  expect(songEntry.textContent).not.toMatch(/Sweet Child — Guns N' Roses/);
  // ...but the topic entry stays artist-less (label stands alone)
  const topicEntry = within(history).getByText('Pentatonic scale').closest('li')!;
  expect(topicEntry.textContent).not.toMatch(/Guns N' Roses/);
});

test('the picker shows song options as "Artist — Title"', async () => {
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Sweet Child', artist: "Guns N' Roses" } as never,
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await user.click(await screen.findByRole('combobox', { name: 'Add a song or topic' }));
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const songsGroup = within(listbox).getByRole('group', { name: 'Songs' });
  expect(within(songsGroup).getByRole('option', { name: "Guns N' Roses — Sweet Child" })).toBeInTheDocument();
});

test('shows the empty history state', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  expect(await screen.findByText('No sessions logged yet.')).toBeInTheDocument();
});

test('#223: a failed history says so, announced, never as empty; Retry reloads only the sessions', async () => {
  mockedService.getAll.mockRejectedValue(new Error('Failed to fetch sessions'));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  expect((await screen.findByText("Couldn't load your sessions.")).closest('[role="alert"]')).toHaveAccessibleName('Loading error');
  expect(screen.queryByText('No sessions logged yet.')).not.toBeInTheDocument();
  const songLoads = mockedSongService.getAllSongs.mock.calls.length;
  const topicLoads = mockedTopicService.getAll.mock.calls.length;

  mockedService.getAll.mockResolvedValue([{ uid: 's1', date: '2026-06-01', instrumentType: 'Bass', items: [] }]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('2026-06-01')).toBeInTheDocument();
  expect(screen.queryByText("Couldn't load your sessions.")).toBeNull();
  expect(mockedSongService.getAllSongs.mock.calls.length).toBe(songLoads); // only the sessions reloaded
  expect(mockedTopicService.getAll.mock.calls.length).toBe(topicLoads);
});

test('#223: failed songs or topics say the menus may be incomplete; Retry reloads only them and keeps the form', async () => {
  mockedSongService.getAllSongs.mockRejectedValueOnce(new Error('down'));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  const message = await screen.findByText("Couldn't load your songs and topics: the song and topic menus may be incomplete.");
  expect(message.closest('[role="alert"]')).not.toBeNull();
  expect(screen.queryByText('Failed to load songs and topics')).toBeNull(); // no banner for a load
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  const sessionLoads = mockedService.getAll.mock.calls.length;

  fireEvent.click(screen.getByRole('button', { name: 'Retry loading songs and topics' }));
  await waitFor(() => expect(screen.queryByText(/Couldn't load your songs and topics/)).toBeNull());
  expect(mockedService.getAll.mock.calls.length).toBe(sessionLoads); // only songs and topics reloaded
  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Bass'); // form kept
});

test('a newly logged session appears in the history', async () => {
  mockedService.create.mockResolvedValue({
    uid: 's-new',
    date: todayLocalDate(),
    instrumentType: 'Bass',
    items: [{ uid: 'i1', sessionUid: 's-new', label: 'Sweet Child' }],
  });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  expect(await screen.findByText(todayLocalDate())).toBeInTheDocument();
  expect(screen.getByText(/Sweet Child/)).toBeInTheDocument();
  expect(screen.queryByText('No sessions logged yet.')).not.toBeInTheDocument();
});

test('#5: the form announces that entries will join the existing session of that day and instrument', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's-bass', date: todayLocalDate(), instrumentType: 'Bass', items: [] },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByRole('list', { name: 'Session history' });

  const notice = 'You already have a Bass session that day — these entries will be added to it.';
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  expect(screen.getByRole('note')).toHaveTextContent(notice);

  // Another instrument, or another day: no session yet, no notice
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-01-02' } });
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
});

test('#5: entries merged into an existing session replace its card, with a dedicated toast', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's-bass', date: todayLocalDate(), instrumentType: 'Bass', note: 'morning', items: [
      { uid: 'i1', sessionUid: 's-bass', label: 'Sweet Child', minutes: 10 },
    ] },
  ]);
  mockedService.create.mockResolvedValue({
    uid: 's-bass', date: todayLocalDate(), instrumentType: 'Bass', note: 'morning', merged: true, items: [
      { uid: 'i1', sessionUid: 's-bass', label: 'Sweet Child', minutes: 10 },
      { uid: 'i2', sessionUid: 's-bass', label: 'Pentatonic scale', minutes: 5 },
    ],
  });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('morning');

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  expect(await screen.findByText('Added to your Bass session.')).toBeInTheDocument();
  await screen.findByText(/Pentatonic scale/);
  // Still one Bass card for the day, not a second one
  const day = screen.getByRole('list', { name: `Sessions of ${todayLocalDate()}` });
  expect(within(day).getAllByText('Bass')).toHaveLength(1);
});

test('a retroactive session is inserted at its chronological place, not on top', async () => {
  const yesterday = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  mockedService.getAll.mockResolvedValue([
    { uid: 's-today', date: todayLocalDate(), instrumentType: 'Guitar', items: [] },
  ]);
  mockedService.create.mockResolvedValue({
    uid: 's-old', date: yesterday, instrumentType: 'Bass', items: [],
  });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText(todayLocalDate());

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: yesterday } });
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  const history = await screen.findByRole('list', { name: 'Session history' });
  await screen.findByText(yesterday);
  const text = history.textContent || '';
  expect(text.indexOf(todayLocalDate())).toBeGreaterThanOrEqual(0);
  expect(text.indexOf(yesterday)).toBeGreaterThan(text.indexOf(todayLocalDate()));
});

test('a slow initial history load does not clobber a session logged meanwhile', async () => {
  let resolveGetAll!: (value: never[]) => void;
  mockedService.getAll.mockReturnValue(new Promise(resolve => { resolveGetAll = resolve; }));
  mockedService.create.mockResolvedValue({
    uid: 's-new', date: todayLocalDate(), instrumentType: 'Bass', items: [],
  });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));
  await screen.findByText(todayLocalDate());

  // The stale GET (computed before the create) finally lands
  resolveGetAll([]);
  await waitFor(() => {
    expect(screen.getByText(todayLocalDate())).toBeInTheDocument();
  });
});

test('a successful create recovers the history from a failed initial load', async () => {
  mockedService.getAll.mockRejectedValue(new Error('Failed to fetch sessions'));
  mockedService.create.mockResolvedValue({
    uid: 's-new', date: todayLocalDate(), instrumentType: 'Bass', items: [],
  });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText("Couldn't load your sessions.");

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  expect(await screen.findByText(todayLocalDate())).toBeInTheDocument();
  expect(screen.queryByText("Couldn't load your sessions.")).not.toBeInTheDocument();
});

test('the initial history is sorted locally even if the server order regresses', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's-old', date: '2026-06-01', instrumentType: 'Bass', items: [] },
    { uid: 's-recent', date: '2026-06-05', instrumentType: 'Guitar', items: [] },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  const history = await screen.findByRole('list', { name: 'Session history' });
  const text = history.textContent || '';
  expect(text.indexOf('2026-06-05')).toBeLessThan(text.indexOf('2026-06-01'));
});

test('#5: the history shows each day once, with its total, then one block per instrument (alphabetical)', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's-guitar', date: '2026-10-13', instrumentType: 'Guitar', items: [
      { uid: 'g1', sessionUid: 's-guitar', label: 'Money', minutes: 20 },
    ] },
    { uid: 's-bass', date: '2026-10-13', instrumentType: 'Bass', items: [
      { uid: 'b1', sessionUid: 's-bass', label: 'Autumn Leaves', minutes: 10 },
      { uid: 'b2', sessionUid: 's-bass', label: 'Learn the fretboard', minutes: 24 },
    ] },
    { uid: 's-older', date: '2026-10-12', instrumentType: 'Bass', items: [
      { uid: 'o1', sessionUid: 's-older', label: 'Hysteria', minutes: 5 },
    ] },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  const history = await screen.findByRole('list', { name: 'Session history' });
  // One header per day, most recent first
  expect(within(history).getAllByText('2026-10-13')).toHaveLength(1);
  const text = history.textContent || '';
  expect(text.indexOf('2026-10-13')).toBeLessThan(text.indexOf('2026-10-12'));

  const day = within(history).getByRole('list', { name: 'Sessions of 2026-10-13' });
  // Day total = 20 + 10 + 24 across instruments
  expect(within(history).getByText('· 54 min')).toBeInTheDocument();
  // Instrument blocks: alphabetical, each with its own total and its own Edit/Delete
  const blocks = within(day).getAllByRole('listitem').filter(li => li.parentElement === day);
  expect(blocks.map(li => within(li).getByText(/^(Bass|Guitar)$/).textContent)).toEqual(['Bass', 'Guitar']);
  expect(within(blocks[0]).getByText('· 34 min')).toBeInTheDocument();
  expect(within(blocks[1]).getByText('· 20 min')).toBeInTheDocument();
  expect(within(blocks[0]).getByRole('button', { name: 'Delete session of 2026-10-13' })).toBeInTheDocument();
  expect(within(blocks[1]).getByRole('button', { name: 'Edit session of 2026-10-13' })).toBeInTheDocument();
});

// #5: within a day the order is alphabetical by instrument, whenever the
// session was logged — a fresh Bass session goes before an earlier Guitar one.
test('a session logged today joins today\'s group at its alphabetical place', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's-morning', date: todayLocalDate(), instrumentType: 'Guitar', note: 'morning run', createdAt: '2026-06-07T08:00:00Z', items: [] },
  ]);
  mockedService.create.mockResolvedValue({
    uid: 's-fresh', date: todayLocalDate(), instrumentType: 'Bass', note: 'fresh run', items: [],
  });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('morning run');

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  const history = await screen.findByRole('list', { name: 'Session history' });
  await screen.findByText('fresh run');
  const text = history.textContent || '';
  expect(text.indexOf('fresh run')).toBeLessThan(text.indexOf('morning run'));
});

const ITEM_UID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function editableSession() {
  return {
    uid: 's-edit',
    date: '2026-06-05',
    instrumentType: 'Bass',
    note: 'old note',
    items: [
      { uid: ITEM_UID, sessionUid: 's-edit', songUid: SONG_UID, topicUid: null, label: 'Sweet Child', minutes: 15 },
    ],
  };
}

// #304: the instrument menu only shows a value it lists — a session logged with a type the list
// no longer offers still shows it when edited, instead of an empty field.
test('editing a session whose instrument is not in the list still shows that instrument', async () => {
  mockedService.getAll.mockResolvedValue([{ ...editableSession(), instrumentType: 'Banjo' }]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Banjo');
});

test('Edit populates the form, shows the banner, and Save sends a diff-by-uid payload', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.update.mockResolvedValue({ ...editableSession(), note: 'new note' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  expect(screen.getByText('Editing session of 2026-06-05')).toBeInTheDocument();
  expect(screen.getByLabelText('Date')).toHaveValue('2026-06-05');
  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Bass');
  // Total is the read-only sum of the entries (the single entry has 15 min)
  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 15 min');
  expect(screen.getByLabelText('Note')).toHaveValue('old note');
  // The combobox shows the resolved label of the selected song, not its ref
  expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Sweet Child')).toBeInTheDocument();
  expect(screen.getByLabelText('Entry 1 minutes')).toHaveValue(15);
  // The former separate search box is gone — search is merged into the combobox
  expect(screen.queryByLabelText('Entry 1 search')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'new note' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalledWith('s-edit', {
      date: '2026-06-05',
      instrumentType: 'Bass',
      note: 'new note',
      items: [{ uid: ITEM_UID, songUid: SONG_UID, minutes: 15 }],
    });
  });
  expect(await screen.findByText('Session updated.')).toBeInTheDocument();
  expect(screen.queryByText('Editing session of 2026-06-05')).not.toBeInTheDocument();
});

test('#5: moving a session onto an existing day and instrument asks to merge, then merges', async () => {
  const guitar = {
    uid: 's-guitar', date: '2026-06-05', instrumentType: 'Guitar', note: 'guitar note',
    items: [{ uid: 'g1', sessionUid: 's-guitar', label: 'Money', minutes: 20 }],
  };
  mockedService.getAll.mockResolvedValue([editableSession(), guitar]);
  mockedService.update
    .mockRejectedValueOnce(new SessionMergeRequiredError('This will merge into your existing Guitar session of 2026-06-05'))
    .mockResolvedValueOnce({
      ...guitar, merged: true, note: 'guitar note\nold note',
      items: [...guitar.items, { uid: ITEM_UID, sessionUid: 's-guitar', label: 'Sweet Child', minutes: 15 }],
    });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  // Bass comes first in the day (alphabetical)
  fireEvent.click((await screen.findAllByRole('button', { name: 'Edit session of 2026-06-05' }))[0]);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));

  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('This will merge into your existing Guitar session of 2026-06-05.')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenLastCalledWith('s-edit', expect.objectContaining({
      instrumentType: 'Guitar', confirmMerge: true,
    }));
  });
  expect(await screen.findByText('Merged into your Guitar session.')).toBeInTheDocument();
  // One Guitar block left for the day, carrying both entries; the Bass session is gone
  const day = screen.getByRole('list', { name: 'Sessions of 2026-06-05' });
  expect(within(day).queryByText('Bass')).not.toBeInTheDocument();
  expect(within(day).getAllByText('Guitar')).toHaveLength(1);
  expect(within(day).getByText(/Sweet Child/)).toBeInTheDocument();
});

test('#5: cancelling the merge keeps the edit open and changes nothing', async () => {
  mockedService.getAll.mockResolvedValue([
    editableSession(),
    { uid: 's-guitar', date: '2026-06-05', instrumentType: 'Guitar', items: [] },
  ]);
  mockedService.update.mockRejectedValueOnce(
    new SessionMergeRequiredError('This will merge into your existing Guitar session of 2026-06-05')
  );

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Edit session of 2026-06-05' }))[0]);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));

  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));

  expect(mockedService.update).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Editing session of 2026-06-05')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('Cancel edit restores a blank form without calling the API', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));

  expect(mockedService.update).not.toHaveBeenCalled();
  expect(screen.queryByText('Editing session of 2026-06-05')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Date')).toHaveValue(todayLocalDate());
  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Select instrument');
  expect(screen.queryByLabelText('Entry 1 minutes')).not.toBeInTheDocument();
});

test('#395: editing a session, an entry is added from the same search and sent without a uid', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.update.mockResolvedValue(editableSession());
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await user.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  await addEntry(2, `topic:${TOPIC_UID}`, '20');
  expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Pentatonic scale')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save session' }));

  await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
  expect(mockedService.update.mock.calls[0][1].items).toEqual([
    { uid: ITEM_UID, songUid: SONG_UID, minutes: 15 },
    { topicUid: TOPIC_UID, minutes: 20 },
  ]);
});

test('#395: a topic found by a 409 that the session already has is not added twice', async () => {
  // The topic is in the session but missing from the loaded topics (created elsewhere since).
  mockedTopicService.getAll.mockResolvedValue([]);
  mockedTopicService.create
    .mockResolvedValueOnce({ uid: TOPIC_UID, name: 'Sweep picking', isSystem: false })
    .mockRejectedValueOnce(new TopicConflictError({ uid: TOPIC_UID, name: 'Sweep picking', isSystem: false }));
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');
  const search = await screen.findByRole('combobox', { name: 'Add a song or topic' });

  await user.type(search, 'Sweep picking');
  await user.click(within(screen.getByRole('listbox', { name: 'Songs and topics' })).getByRole('option', { name: 'Create topic "Sweep picking"' }));
  await waitFor(() => expect(screen.getByLabelText('Entry 1 minutes')).toBeInTheDocument());

  // Typed with other accents: no exact match on the client, Create offered, the server says 409
  await user.type(search, 'Swéep pickings');
  await user.click(within(screen.getByRole('listbox', { name: 'Songs and topics' })).getByRole('option', { name: 'Create topic "Swéep pickings"' }));
  await waitFor(() => expect(mockedTopicService.create).toHaveBeenCalledTimes(2));

  expect(within(screen.getByRole('list', { name: 'Entries' })).getAllByRole('listitem')).toHaveLength(1);
});

test('#395: text left in the entry search is cleared on entering and leaving edit mode', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const search = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.type(search, 'tun');

  await user.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));
  expect(screen.getByRole('combobox', { name: 'Add a song or topic' })).toHaveValue('');

  await user.type(screen.getByRole('combobox', { name: 'Add a song or topic' }), 'tun');
  await user.click(screen.getByRole('button', { name: 'Cancel edit' }));
  expect(screen.getByRole('combobox', { name: 'Add a song or topic' })).toHaveValue('');
});

test('an orphan entry shows its snapshot label and is sent back without a ref (FR4)', async () => {
  const orphanSession = {
    ...editableSession(),
    items: [{ uid: ITEM_UID, sessionUid: 's-edit', songUid: null, topicUid: null, label: 'Ghost topic', minutes: 10 }],
  };
  mockedService.getAll.mockResolvedValue([orphanSession]);
  mockedService.update.mockResolvedValue(orphanSession);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  // The combobox shows the FR4 snapshot as its value; the ref stays empty
  expect(within(screen.getByRole('list', { name: 'Entries' })).getByText('Ghost topic')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalledWith('s-edit', expect.objectContaining({
      items: [{ uid: ITEM_UID, minutes: 10 }],
    }));
  });
});

test('removing an entry in edit mode omits it from the payload', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.update.mockResolvedValue(editableSession());

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove entry 1' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalledWith('s-edit', expect.objectContaining({ items: [] }));
  });
});

test('FR13 (Epic 8) in edit mode: the Total tracks the entries and never sends durationMinutes', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.update.mockResolvedValue(editableSession());

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  // The single entry has 15 min → Total shows 15, recomputed live as it changes
  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 15 min');
  fireEvent.change(screen.getByLabelText('Entry 1 minutes'), { target: { value: '20' } });
  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries · 20 min');

  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalled();
    // No durationMinutes key is ever sent
    expect(mockedService.update.mock.calls[0][1]).not.toHaveProperty('durationMinutes');
  });
});

test('entering edit mode moves focus to the Date field', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  expect(screen.getByLabelText('Date')).toHaveFocus();
});

test('Delete session asks for confirmation naming the session, then removes it', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.remove.mockResolvedValue(undefined);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete session of 2026-06-05' }));

  expect(screen.getByText('Are you sure you want to delete the session of 2026-06-05 (Bass)?')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  // #377: the window closes once the delete went through.
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(mockedService.remove).toHaveBeenCalledWith('s-edit');
  expect(await screen.findByText('Session deleted.')).toBeInTheDocument();
  expect(screen.queryByText('2026-06-05')).not.toBeInTheDocument();
});

// #377 / #352: the window sits in the top layer, so its error shows in it; it stays open for a retry.
test('a failed Delete session shows its error in the window, which stays open, and keeps the session', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.remove.mockRejectedValueOnce(new Error('500'));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete session of 2026-06-05' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the session.");
  expect(screen.getByRole('dialog', { name: 'Delete session' })).toBeInTheDocument();
  expect(screen.getAllByText('2026-06-05').length).toBeGreaterThan(0);
});

test('a failed merge shows its error in the Merge sessions window, which stays open', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const guitar = { uid: 's-guitar', date: '2026-06-05', instrumentType: 'Guitar', note: null, items: [] };
  mockedService.getAll.mockResolvedValue([editableSession(), guitar]);
  mockedService.update
    .mockRejectedValueOnce(new SessionMergeRequiredError('This will merge into your existing Guitar session of 2026-06-05'))
    .mockRejectedValueOnce(new Error('500'));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Edit session of 2026-06-05' }))[0]);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
  const dialog = await screen.findByRole('dialog', { name: 'Merge sessions' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't merge the sessions.");
  expect(screen.getByRole('dialog', { name: 'Merge sessions' })).toBeInTheDocument();
});

test('cancelling the session delete dialog keeps the session', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete session of 2026-06-05' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

  expect(mockedService.remove).not.toHaveBeenCalled();
  expect(screen.getByText('2026-06-05')).toBeInTheDocument();
});

test('FR12: the most recently logged instrument is pre-filled', async () => {
  mockedService.getAll.mockResolvedValue([
    // Higher in the date sort, but logged a while ago
    { uid: 's-retro', date: todayLocalDate(), instrumentType: 'Bass', createdAt: '2026-06-01T10:00:00Z', items: [] },
    // Lower in the date sort, but the most recent ENTRY (max createdAt)
    { uid: 's-recent', date: '2026-01-15', instrumentType: 'Guitar', createdAt: '2026-06-07T09:00:00Z', items: [] },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await waitFor(() => {
    expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Guitar');
  });
});

test('FR12: a manual instrument choice made before the data arrives is not overwritten', async () => {
  let resolveGetAll!: (value: never[]) => void;
  mockedService.getAll.mockReturnValue(new Promise(resolve => { resolveGetAll = resolve; }));

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Drums');

  resolveGetAll([
    { uid: 's1', date: todayLocalDate(), instrumentType: 'Guitar', createdAt: '2026-06-07T09:00:00Z', items: [] },
  ] as never);

  await screen.findByText(todayLocalDate());
  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Drums');
});

test('FR12: recently logged songs and topics appear first, deduplicated, current names, deleted refs excluded', async () => {
  const DELETED_TOPIC = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  mockedService.getAll.mockResolvedValue([
    {
      uid: 's1', date: todayLocalDate(), instrumentType: 'Bass', createdAt: '2026-06-07T09:00:00Z',
      items: [
        { uid: 'i1', sessionUid: 's1', topicUid: TOPIC_UID, label: 'Old snapshot name', minutes: 10 },
        { uid: 'i2', sessionUid: 's1', songUid: SONG_UID, label: 'Sweet Child', minutes: 5 },
        // Deleted topic: not in the loaded topics → must be excluded
        { uid: 'i3', sessionUid: 's1', topicUid: DELETED_TOPIC, label: 'Ghost topic', minutes: 5 },
        // Duplicate of i2 → deduplicated
        { uid: 'i4', sessionUid: 's1', songUid: SONG_UID, label: 'Sweet Child' },
      ],
    },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findAllByText(/Sweet Child/);

  await user.click(await screen.findByRole('combobox', { name: 'Add a song or topic' }));
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const recentGroup = within(listbox).getByRole('group', { name: 'Recent' });
  const recentOptions = within(recentGroup).getAllByRole('option');

  // Order of first occurrence, deduplicated, current name (not the stale snapshot)
  expect(recentOptions.map(o => o.textContent)).toEqual(['Pentatonic scale', 'Sweet Child']);
  expect(within(recentGroup).queryByText('Ghost topic')).not.toBeInTheDocument();
  // Recent group is rendered before Songs/Topics groups
  const groups = within(listbox).getAllByRole('group');
  expect(groups[0]).toHaveAccessibleName('Recent');
});

test('FR12: instant search filters the picker suggestions and clearing restores them', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });

  await retype(input, 'penta');
  expect(within(listbox).getByRole('option', { name: 'Pentatonic scale' })).toBeInTheDocument();
  expect(within(listbox).queryByRole('option', { name: 'Sweet Child' })).not.toBeInTheDocument();

  await retype(input, '');
  expect(within(listbox).getByRole('option', { name: 'Sweet Child' })).toBeInTheDocument();
});

test('FR12: Recent is ordered by creation time, capped at 5', async () => {
  const topicUids = Array.from({ length: 6 }, (_, i) => `${i}aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${i}`);
  mockedTopicService.getAll.mockResolvedValue(topicUids.map((uid, i) => ({ uid, name: `Topic ${i}` })));
  mockedService.getAll.mockResolvedValue([
    // Top of the DATE sort but logged long ago: its items must NOT outrank
    { uid: 's-old-log', date: todayLocalDate(), instrumentType: 'Bass', createdAt: '2026-06-01T10:00:00Z',
      items: [{ uid: 'iA', sessionUid: 's-old-log', topicUid: topicUids[5], label: 'Topic 5' }] },
    // Logged just now (retroactive date): its items come FIRST
    { uid: 's-fresh-log', date: '2026-01-15', instrumentType: 'Guitar', createdAt: '2026-06-07T09:00:00Z',
      items: topicUids.slice(0, 5).map((uid, i) => ({ uid: `i${i}`, sessionUid: 's-fresh-log', topicUid: uid, label: `Topic ${i}` })) },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText(todayLocalDate());

  await user.click(await screen.findByRole('combobox', { name: 'Add a song or topic' }));
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });
  const recentGroup = within(listbox).getByRole('group', { name: 'Recent' });
  const names = within(recentGroup).getAllByRole('option').map(o => o.textContent);

  // 5 max, and the freshly logged session's items fill the slots first
  expect(names).toEqual(['Topic 0', 'Topic 1', 'Topic 2', 'Topic 3', 'Topic 4']);
});

test('FR12: search is accent-insensitive (French songlist)', async () => {
  mockedSongService.getAllSongs.mockResolvedValue([
    { uid: SONG_UID, title: 'Étude en mi' } as never,
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
  await user.click(input);
  const listbox = await screen.findByRole('listbox', { name: 'Songs and topics' });

  await retype(input, 'etude');

  expect(within(listbox).getByRole('option', { name: 'Étude en mi' })).toBeInTheDocument();
  expect(within(listbox).queryByRole('option', { name: 'Pentatonic scale' })).not.toBeInTheDocument();
});

test('FR12: a legacy instrument absent from the options is never pre-filled', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 's1', date: todayLocalDate(), instrumentType: 'Cello', createdAt: '2026-06-07T09:00:00Z', items: [] },
  ]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText(todayLocalDate());

  expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Select instrument');
  expect(screen.getByRole('button', { name: 'Log session' })).toBeDisabled();
});

test('FR12: Enter in the picker does not submit the session', async () => {
  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  await addEntry(1, `song:${SONG_UID}`);

  await user.type(screen.getByRole('combobox', { name: 'Add a song or topic' }), 'zzz{Enter}');

  expect(mockedService.create).not.toHaveBeenCalled();
});

// jsdom sanitizes number inputs itself, so Safari's permissive typing cannot be
// simulated end-to-end here — the keystroke filter is tested directly instead
// (epic-2 retro action #1)
test('digitsOnly strips everything Safari lets through on number inputs', () => {
  expect(digitsOnly('abc')).toBe('');
  expect(digitsOnly('12abc')).toBe('12');
  expect(digitsOnly('1e5')).toBe('15');
  expect(digitsOnly('-40')).toBe('40');
  expect(digitsOnly('4 0.5')).toBe('405');
  expect(digitsOnly('')).toBe('');
});

test('the history is hidden while editing and comes back on cancel (3.2 field feedback)', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByRole('list', { name: 'Session history' });

  fireEvent.click(screen.getByRole('button', { name: 'Edit session of 2026-06-05' }));
  expect(screen.queryByRole('list', { name: 'Session history' })).not.toBeInTheDocument();
  expect(screen.queryByText('History')).not.toBeInTheDocument();
  // The live region stays mounted (sr-only) so AT announcements survive edit mode
  expect(screen.getByRole('status', { name: 'History status' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
  expect(screen.getByRole('list', { name: 'Session history' })).toBeInTheDocument();
});

test('the edit banner offers a confirmed Delete session (3.2 field feedback)', async () => {
  mockedService.getAll.mockResolvedValue([editableSession()]);
  mockedService.remove.mockResolvedValue(undefined);

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit session of 2026-06-05' }));

  // The banner's Delete is the only one visible (history is hidden)
  fireEvent.click(screen.getByRole('button', { name: 'Delete session of 2026-06-05' }));
  expect(screen.getByText('Are you sure you want to delete the session of 2026-06-05 (Bass)?')).toBeInTheDocument();

  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  await waitFor(() => {
    expect(mockedService.remove).toHaveBeenCalledWith('s-edit');
  });
  // Deleting the session being edited exits edit mode (2.4 acquis) — the
  // history is visible again, without the deleted session
  expect(screen.queryByText('Editing session of 2026-06-05')).not.toBeInTheDocument();
  expect(await screen.findByText('No sessions logged yet.')).toBeInTheDocument();
});

describe('heatmap deep-links (3.2)', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  test('?date= pre-fills the date field and cleans the URL (AC5)', async () => {
    window.history.pushState({}, '', '/my-sessions?date=2026-02-15');

    render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

    expect(screen.getByLabelText('Date')).toHaveValue('2026-02-15');
    expect(window.location.search).toBe('');
    await screen.findByText('No sessions logged yet.');
  });

  test('URL cleanup removes only the consumed params, keeping the rest and the hash', async () => {
    window.history.pushState({}, '', '/my-sessions?date=2026-02-15&tab=stats#anchor');

    render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

    expect(screen.getByLabelText('Date')).toHaveValue('2026-02-15');
    expect(window.location.search).toBe('?tab=stats');
    expect(window.location.hash).toBe('#anchor');
    await screen.findByText('No sessions logged yet.');
  });

  test('a future or non-calendar ?date= is silently ignored', async () => {
    for (const param of ['2099-01-01', '2026-02-31', '1899-12-31', 'garbage']) {
      window.history.pushState({}, '', `/my-sessions?date=${param}`);
      const { unmount } = render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

      expect(screen.getByLabelText('Date')).toHaveValue(todayLocalDate());
      unmount();
    }
  });

  test('?edit=<uid> opens the session in edit mode once loaded (AC4)', async () => {
    mockedService.getAll.mockResolvedValue([editableSession()]);
    window.history.pushState({}, '', '/my-sessions?edit=s-edit');

    render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

    expect(await screen.findByText('Editing session of 2026-06-05')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Instrument' })).toHaveTextContent('Bass');
    expect(window.location.search).toBe('');
  });

  test('an unknown ?edit uid is silently ignored', async () => {
    mockedService.getAll.mockResolvedValue([editableSession()]);
    window.history.pushState({}, '', '/my-sessions?edit=does-not-exist');

    render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

    await screen.findByText('2026-06-05');
    expect(screen.queryByText(/Editing session of/)).not.toBeInTheDocument();
  });
});

test('Epic 8 (option B): logging with no entry falls back to a Free practice entry + toast', async () => {
  // The default fixture has no system topic; provide one here.
  mockedTopicService.getAll.mockResolvedValue([
    { uid: TOPIC_UID, name: 'Pentatonic scale' },
    { uid: FREE_UID, name: 'Free practice', isSystem: true },
  ]);
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Guitar' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  // Wait for topics (incl. the system one) to load before submitting
  await screen.findByText('No sessions logged yet.');

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  await waitFor(() => {
    // No song/topic chosen → a single Free practice entry, floored to 1 minute
    // (a logged session always carries at least 1 min)
    expect(mockedService.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ topicUid: FREE_UID, minutes: 1 }] })
    );
  });
  expect(await screen.findByText('Logged as Free practice.')).toBeInTheDocument();
});

test('#5: Free practice added to the existing session says both in one toast', async () => {
  mockedTopicService.getAll.mockResolvedValue([
    { uid: FREE_UID, name: 'Free practice', isSystem: true },
  ]);
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Bass', merged: true, items: [] });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await screen.findByText('No sessions logged yet.');

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  expect(await screen.findByText('Added Free practice to your Bass session.')).toBeInTheDocument();
});

test('Epic 8: a session whose entries have no minutes is floored to 1 minute on the first entry', async () => {
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Bass' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Bass');
  await addEntry(1, `song:${SONG_UID}`); // a song entry, but no minutes entered

  // The read-only Total still shows the live (pre-floor) sum of 0 → neutral dash
  expect(screen.getByRole('group', { name: /^Entries/ })).toHaveAccessibleName('Entries');

  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));
  await waitFor(() => {
    // On submit, the timeless session is floored to 1 min on its first entry
    expect(mockedService.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ songUid: SONG_UID, minutes: 1 }] })
    );
  });
});

test('logging with no entry and no system topic available degrades to an empty session', async () => {
  // Default fixture: only a normal topic, no isSystem → nothing to fall back to
  mockedService.create.mockResolvedValue({ uid: 's1', date: todayLocalDate(), instrumentType: 'Guitar' });

  render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);

  await chooseOption(screen.getByRole('combobox', { name: 'Instrument' }), 'Guitar');
  fireEvent.click(screen.getByRole('button', { name: 'Log session' }));

  await waitFor(() => {
    expect(mockedService.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: undefined })
    );
  });
  expect(await screen.findByText('Session logged.')).toBeInTheDocument();
});

describe('#84: the entry picker finds a song or topic as the Songlist does', () => {
  // Types in a fresh entry's picker and returns its open listbox.
  async function searchEntry(text: string) {
    render(<ToastProvider><MemoryRouter future={ROUTER_FUTURE}><MySessionsPage /></MemoryRouter></ToastProvider>);
    const input = await screen.findByRole('combobox', { name: 'Add a song or topic' });
    await user.click(input);
    await retype(input, text);
    return screen.findByRole('listbox', { name: 'Songs and topics' });
  }

  const twoSongs = [
    { uid: 's1', title: 'Back in Black', artist: 'AC/DC' },
    { uid: 's2', title: 'Wonderwall', artist: 'Oasis' },
  ];

  test('"acdc" finds AC/DC, and only it', async () => {
    mockedSongService.getAllSongs.mockResolvedValue(twoSongs as never);

    const listbox = await searchEntry('acdc');

    expect(await within(listbox).findByRole('option', { name: 'AC/DC — Back in Black' })).toBeInTheDocument();
    expect(within(listbox).queryByRole('option', { name: 'Oasis — Wonderwall' })).not.toBeInTheDocument();
  });

  test('an artist alias typed in full ("rhcp") finds its artist', async () => {
    mockedAliasService.list.mockResolvedValue([{ uid: 'a1', alias: 'RHCP', artist: 'Red Hot Chili Peppers' }]);
    mockedSongService.getAllSongs.mockResolvedValue([
      { uid: 's1', title: 'Otherside', artist: 'Red Hot Chili Peppers' },
      { uid: 's2', title: 'Wonderwall', artist: 'Oasis' },
    ] as never);

    const listbox = await searchEntry('rhcp');

    expect(await within(listbox).findByRole('option', { name: 'Red Hot Chili Peppers — Otherside' })).toBeInTheDocument();
    expect(within(listbox).queryByRole('option', { name: 'Oasis — Wonderwall' })).not.toBeInTheDocument();
  });

  test('when the aliases fail to load, search still works and no error shows', async () => {
    mockedAliasService.list.mockRejectedValue(new Error('network'));
    mockedSongService.getAllSongs.mockResolvedValue(twoSongs as never);

    const listbox = await searchEntry('acdc');

    expect(await within(listbox).findByRole('option', { name: 'AC/DC — Back in Black' })).toBeInTheDocument();
    // the page's load regions are always there (#153): none may say anything
    expect(screen.queryAllByRole('alert').filter(el => el.textContent)).toEqual([]);
    expect(screen.queryByText(/error|failed|couldn/i)).not.toBeInTheDocument();
  });

  test('"rock and roll" finds the topic "Rock & Roll", and "Create topic" is still offered', async () => {
    mockedTopicService.getAll.mockResolvedValue([
      { uid: TOPIC_UID, name: 'Rock & Roll' },
      { uid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Pentatonic scale' },
    ]);

    const listbox = await searchEntry('rock and roll');

    const topicsGroup = await within(listbox).findByRole('group', { name: 'Topics' });
    expect(within(topicsGroup).getByRole('option', { name: 'Rock & Roll' })).toBeInTheDocument();
    expect(within(topicsGroup).queryByRole('option', { name: 'Pentatonic scale' })).not.toBeInTheDocument();
    // Same topic only ignores case and accents, as the database does (not punctuation).
    expect(within(listbox).getByRole('option', { name: 'Create topic "rock and roll"' })).toBeInTheDocument();
  });

  test('the Recent group follows the same rules as Songs and Topics', async () => {
    mockedSongService.getAllSongs.mockResolvedValue(twoSongs as never);
    mockedTopicService.getAll.mockResolvedValue([{ uid: TOPIC_UID, name: 'Rock & Roll' }]);
    mockedService.getAll.mockResolvedValue([
      {
        uid: 'p1', date: todayLocalDate(), instrumentType: 'Bass', createdAt: '2026-06-07T09:00:00Z',
        items: [
          { uid: 'i1', sessionUid: 'p1', songUid: 's1', label: 'AC/DC - Back in Black', minutes: 10 },
          { uid: 'i2', sessionUid: 'p1', songUid: 's2', label: 'Oasis - Wonderwall', minutes: 10 },
          { uid: 'i3', sessionUid: 'p1', topicUid: TOPIC_UID, label: 'Rock & Roll', minutes: 10 },
        ],
      },
    ] as never);

    const songsListbox = await searchEntry('acdc');
    const recentSongs = await within(songsListbox).findByRole('group', { name: 'Recent' });
    expect(within(recentSongs).getAllByRole('option').map(o => o.textContent)).toEqual(['AC/DC — Back in Black']);

    await retype(screen.getByRole('combobox', { name: 'Add a song or topic' }), 'rock and roll');
    const recentTopics = within(screen.getByRole('listbox', { name: 'Songs and topics' })).getByRole('group', { name: 'Recent' });
    expect(within(recentTopics).getAllByRole('option').map(o => o.textContent)).toEqual(['Rock & Roll']);
  });

  test('a topic named in Cyrillic is found when typed exactly ("Чайковский")', async () => {
    mockedTopicService.getAll.mockResolvedValue([{ uid: TOPIC_UID, name: 'Чайковский' }]);

    const listbox = await searchEntry('Чайковский');

    const topicsGroup = await within(listbox).findByRole('group', { name: 'Topics' });
    expect(within(topicsGroup).getByRole('option', { name: 'Чайковский' })).toBeInTheDocument();
  });

  test('an existing topic typed with other accents and case offers no "Create topic"', async () => {
    mockedTopicService.getAll.mockResolvedValue([{ uid: TOPIC_UID, name: 'Étude' }]);

    const listbox = await searchEntry('ETUDE');

    expect(await within(listbox).findByRole('option', { name: 'Étude' })).toBeInTheDocument();
    expect(within(listbox).queryByRole('group', { name: 'Create' })).not.toBeInTheDocument();
  });
});

// #372: the entry field holds one picked song or topic (the brick's picked mode), as "Filter by
// playlist": after a pick its label is selected, so typing replaces it ("Sweet Childpen" found
// nothing); Escape puts the label back over what was typed.

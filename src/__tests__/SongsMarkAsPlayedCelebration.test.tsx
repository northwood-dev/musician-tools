import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';

// #344 / #349: once a play is recorded, the song page's "Mark as played" celebrates: the button
// bumps, a halo widens around it and the notes ♪ ♫ ♩ rise from it. Only once the play is
// recorded (never on failure), each mark its own, and nothing when the system asks to reduce
// motion. The notes are decorative (aria-hidden): the toast stays the announcement. jsdom can't
// see the motion itself: that is checked in Chrome.

const SOLO = { uid: 'song-solo', title: 'Alpha', artist: 'A', instrument: ['Guitar'] };
const DUO = { uid: 'song-duo', title: 'Bravo', artist: 'B', instrument: ['Guitar', 'Bass'] };

jest.mock('../services/songService', () => ({
  songService: {
    getAllSongs: jest.fn(),
    getSong: jest.fn(),
    updateSong: jest.fn().mockResolvedValue({}),
    createSong: jest.fn().mockResolvedValue({}),
    deleteSong: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('../services/instrumentService', () => ({
  instrumentService: { getAll: jest.fn().mockResolvedValue([]) },
}));
jest.mock('../services/songPlayService', () => ({
  songPlayService: {
    getPlays: jest.fn().mockResolvedValue([]), getLastPlays: jest.fn().mockResolvedValue({}),
    markPlayed: jest.fn(),
    getLastPlayForInstrument: jest.fn(),
  },
}));
jest.mock('../services/playlistService', () => ({
  playlistService: { getAllPlaylists: jest.fn().mockResolvedValue([]) },
}));

import { songService } from '../services/songService';
import { songPlayService } from '../services/songPlayService';

const markPlayed = songPlayService.markPlayed as jest.Mock;
const toast = () => screen.getByRole('status', { name: 'Notification' });
const notes = () => ['♪', '♫', '♩'].flatMap(glyph => screen.queryAllByText(glyph));
const originalMatchMedia = window.matchMedia;

function reduceMotion(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion: reduce'),
    media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  (songService.getAllSongs as jest.Mock).mockResolvedValue([SOLO, DUO]);
  (songService.getSong as jest.Mock).mockImplementation(async (uid: string) => [SOLO, DUO].find(song => song.uid === uid));
  markPlayed.mockResolvedValue({});
  reduceMotion(false);
});

// The celebration lives on the body, outside what the test unmounts: drop a previous test's.
afterEach(() => { notes().forEach(note => note.closest('[aria-hidden="true"]')?.remove()); });
afterAll(() => { window.matchMedia = originalMatchMedia; });

test('one instrument: once the play is recorded, the notes rise, hidden from screen readers', async () => {
  renderSongs(`/songs/${SOLO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });
  expect(notes()).toEqual([]);

  fireEvent.click(button);

  await waitFor(() => expect(toast()).toHaveTextContent('Marked as played on Guitar'));
  await waitFor(() => expect(notes().map(note => note.textContent).sort()).toEqual(['♩', '♪', '♫']));
  for (const note of notes()) {
    expect(note.closest('[aria-hidden="true"]')).not.toBeNull();
    // Drawn above the page, never inside the button (a glass-effect ancestor would trap it).
    expect(button.contains(note)).toBe(false);
  }
});

test('several instruments: picking one in the panel celebrates too', async () => {
  renderSongs(`/songs/${DUO.uid}`);
  fireEvent.click(await screen.findByRole('button', { name: 'Mark as played' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Guitar/ }));

  await waitFor(() => expect(toast()).toHaveTextContent('Marked as played on Guitar'));
  await waitFor(() => expect(notes()).toHaveLength(3));
});

test('a failed mark shows the error and no notes', async () => {
  markPlayed.mockRejectedValue(new Error('down'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  renderSongs(`/songs/${SOLO.uid}`);

  fireEvent.click(await screen.findByRole('button', { name: 'Mark as played' }));

  expect((await screen.findByText("Couldn't mark the song as played on Guitar.")).closest('[role="alert"]')).not.toBeNull();
  expect(notes()).toEqual([]);
});

test('two marks in a row: two celebrations', async () => {
  renderSongs(`/songs/${SOLO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });

  fireEvent.click(button);
  await waitFor(() => expect(notes()).toHaveLength(3));
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);

  await waitFor(() => expect(notes()).toHaveLength(6));
});

// jsdom runs no animation: each part's end (or cancel) is fired by hand, as a browser would.
function endAnimations(layer: Element, type: 'animationend' | 'animationcancel') {
  for (const part of Array.from(layer.children)) fireEvent(part, new Event(type, { bubbles: true }));
}

test('each celebration cleans itself up once its animations are over, or cancelled', async () => {
  renderSongs(`/songs/${SOLO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });

  fireEvent.click(button);
  await waitFor(() => expect(notes()).toHaveLength(3));
  await waitFor(() => expect(button).toBeEnabled());
  const first = notes()[0].closest('[aria-hidden="true"]')!;
  fireEvent.click(button);
  await waitFor(() => expect(notes()).toHaveLength(6));
  const second = notes().map(note => note.closest('[aria-hidden="true"]')!).find(layer => layer !== first)!;

  endAnimations(first, 'animationend');
  expect(first).not.toBeInTheDocument();
  expect(notes()).toHaveLength(3);

  endAnimations(second, 'animationcancel');
  expect(notes()).toEqual([]);
});

test('when the system asks to reduce motion, the mark succeeds and nothing moves', async () => {
  reduceMotion(true);
  renderSongs(`/songs/${SOLO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });

  fireEvent.click(button);

  await waitFor(() => expect(toast()).toHaveTextContent('Marked as played on Guitar'));
  expect(notes()).toEqual([]);
  // No bump either (the class that makes the button grow).
  expect(button).not.toHaveClass('played-bump');
});

describe('#350: the selection bar', () => {
  const GUITAR_SONGS = [
    { uid: 'g1', title: 'One', artist: 'X', instrument: ['Guitar'] },
    { uid: 'g2', title: 'Two', artist: 'Y', instrument: ['Guitar'] },
    { uid: 'g3', title: 'Three', artist: 'Z', instrument: ['Guitar'] },
  ];
  const selectSong = async (title: string) => {
    fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(title) }));
  };
  const selectAllThree = async () => {
    localStorage.setItem('songsInstrumentFilter', 'Guitar');
    (songService.getAllSongs as jest.Mock).mockResolvedValue(GUITAR_SONGS);
    renderSongs();
    for (const song of GUITAR_SONGS) await selectSong(song.title);
    return screen.findByRole('button', { name: 'Mark as played on Guitar' });
  };

  test('three songs marked at once: one celebration, not three', async () => {
    const button = await selectAllThree();

    fireEvent.click(button);

    await waitFor(() => expect(markPlayed).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(notes()).toHaveLength(3));
    for (const note of notes()) expect(note.closest('[aria-hidden="true"]')).not.toBeNull();
    // The bar stays, so the toast is what says it worked (#350).
    expect(toast()).toHaveTextContent('3 songs marked as played on Guitar.');
  });

  test('one song: the toast says "1 song"', async () => {
    localStorage.setItem('songsInstrumentFilter', 'Guitar');
    (songService.getAllSongs as jest.Mock).mockResolvedValue(GUITAR_SONGS);
    renderSongs();
    await selectSong('Two');

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as played on Guitar' }));

    await waitFor(() => expect(toast()).toHaveTextContent('1 song marked as played on Guitar.'));
  });

  test('the songs stay selected after the mark: the bar stays, ready for another action', async () => {
    const button = await selectAllThree();

    fireEvent.click(button);

    await waitFor(() => expect(markPlayed).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByText(/3 songs selected/)).toBeInTheDocument();
    for (const song of GUITAR_SONGS) expect(screen.getByRole('checkbox', { name: new RegExp(song.title) })).toBeChecked();
  });

  test('a failed mark shows the error and no notes', async () => {
    markPlayed.mockRejectedValue(new Error('down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const button = await selectAllThree();

    fireEvent.click(button);

    expect((await screen.findByText("Couldn't mark 3 songs as played on Guitar. They are still selected.")).closest('[role="alert"]')).not.toBeNull();
    expect(notes()).toEqual([]);
  });

  test('a batch that stops half way shows what was marked and keeps only the others selected', async () => {
    markPlayed
      .mockImplementationOnce(async (songUid: string) => ({ uid: 'p1', songUid, instrumentType: 'Guitar', instrumentUid: null, playedAt: new Date().toISOString() }))
      .mockRejectedValueOnce(new Error('down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const button = await selectAllThree();

    fireEvent.click(button);

    expect((await screen.findByText("Couldn't mark 2 of 3 songs as played on Guitar. They are still selected.")).closest('[role="alert"]')).not.toBeNull();
    expect(notes()).toEqual([]);
    // One was recorded: its Last played shows it, and it leaves the selection so a retry can't
    // mark it twice. Two and Three wait for the retry.
    const row = (title: string) => screen.getByRole('checkbox', { name: new RegExp(title) }).closest('tr')!;
    expect(row('One')).toHaveTextContent('just now');
    expect(screen.getByRole('checkbox', { name: /One/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Two/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Three/ })).toBeChecked();
  });
});

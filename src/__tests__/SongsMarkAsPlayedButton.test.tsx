import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';
import { pressOutside } from '../test/pressOutside';

// #327 (#288): one "Mark as played" for the song, on the right of the page title, in edit mode.
// One instrument: one click records it. Several: it opens a panel listing them with their last
// played date; picking one records it and closes the panel. Then the row's "Last played"
// updates and the toast says "Marked as played on {instrument}".

const SOLO = { uid: 'song-solo', title: 'Alpha', artist: 'A', instrument: ['Guitar'] };
const DUO = { uid: 'song-duo', title: 'Bravo', artist: 'B', instrument: ['Guitar', 'Bass'] };
const plays: Record<string, Array<{ uid: string; songUid: string; instrumentType: string; instrumentUid: null; playedAt: string }>> = {};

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
    getPlays: jest.fn(), getLastPlays: jest.fn().mockResolvedValue({}),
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
// An instrument row's header: its title button and, on the right, its "Last played".
const rowLastPlayed = (instrument: string) => screen.getByRole('button', { name: instrument }).parentElement!;

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  plays[SOLO.uid] = [];
  plays[DUO.uid] = [{ uid: 'p1', songUid: DUO.uid, instrumentType: 'Guitar', instrumentUid: null, playedAt: '2026-03-01T10:00:00.000Z' }];
  (songService.getAllSongs as jest.Mock).mockResolvedValue([SOLO, DUO]);
  (songService.getSong as jest.Mock).mockImplementation(async (uid: string) => [SOLO, DUO].find(song => song.uid === uid));
  (songPlayService.getPlays as jest.Mock).mockImplementation(async (uid: string) => [...(plays[uid] ?? [])]);
  markPlayed.mockImplementation(async (uid: string, { instrumentType }: { instrumentType: string }) => {
    plays[uid] = [{ uid: `p-${instrumentType}`, songUid: uid, instrumentType, instrumentUid: null, playedAt: new Date().toISOString() }, ...(plays[uid] ?? [])];
    return {};
  });
});

test('one instrument: one click records it, its row updates and the message shows', async () => {
  renderSongs(`/songs/${SOLO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });
  expect(button).toHaveClass('btn-primary');
  expect(button).not.toHaveAttribute('aria-expanded');
  expect(rowLastPlayed('Guitar')).toHaveTextContent('Last played: -');

  fireEvent.click(button);

  await waitFor(() => expect(markPlayed).toHaveBeenCalledWith(SOLO.uid, expect.objectContaining({ instrumentType: 'Guitar' })));
  await waitFor(() => expect(rowLastPlayed('Guitar')).toHaveTextContent('Last played: just now'));
  expect(toast()).toHaveTextContent('Marked as played on Guitar');
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('several instruments: the panel lists them with their dates, picking one records it and closes the panel', async () => {
  renderSongs(`/songs/${DUO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });
  expect(button).toHaveClass('btn-primary');
  // Several instruments: the button shows a drawn chevron (a menu opens), hidden from screen readers.
  expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  await waitFor(() => expect(rowLastPlayed('Guitar')).toHaveTextContent('Last played: Mar 1, 2026'));

  fireEvent.click(button);
  const panel = await screen.findByRole('dialog');
  expect(button).toHaveAttribute('aria-expanded', 'true');
  const choices = within(panel).getAllByRole('button').map(b => b.textContent);
  expect(choices).toEqual(['Guitar · last Mar 1, 2026', 'Bass · never']);
  expect(markPlayed).not.toHaveBeenCalled();

  fireEvent.click(within(panel).getByRole('button', { name: 'Bass · never' }));

  await waitFor(() => expect(markPlayed).toHaveBeenCalledWith(DUO.uid, expect.objectContaining({ instrumentType: 'Bass' })));
  expect(markPlayed).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(rowLastPlayed('Bass')).toHaveTextContent('Last played: just now'));
  expect(rowLastPlayed('Guitar')).toHaveTextContent('Last played: Mar 1, 2026');
  expect(toast()).toHaveTextContent('Marked as played on Bass');
});

test('several instruments: Escape and an outside press close the panel without recording', async () => {
  renderSongs(`/songs/${DUO.uid}`);
  const button = await screen.findByRole('button', { name: 'Mark as played' });

  fireEvent.click(button);
  fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(button).toHaveFocus());

  fireEvent.click(button);
  await screen.findByRole('dialog');
  await pressOutside(document.body);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(markPlayed).not.toHaveBeenCalled();
});

test('the instrument rows no longer carry their own "Mark as played"', async () => {
  renderSongs(`/songs/${DUO.uid}`);
  await screen.findByRole('button', { name: 'Mark as played' });
  expect(screen.getAllByRole('button', { name: /Mark as played/ })).toHaveLength(1);
});

test('no "Mark as played" on a new song', async () => {
  renderSongs('/songs/new');
  await screen.findByRole('heading', { name: 'Add song' });
  expect(screen.queryByRole('button', { name: /Mark as played/ })).toBeNull();
});

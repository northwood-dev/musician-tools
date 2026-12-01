import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';

// #250: Mark as played on a song with no duration leaves its session entry without minutes.
// The server says so (`noDuration`), and the page tells the user why the session shows 0.
jest.mock('../services/songService', () => ({
  SongsGoneError: class extends Error {},
  songService: {
    getAllSongs: jest.fn(),
    getSong: jest.fn().mockResolvedValue({}),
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

const mockedSongs = songService as jest.Mocked<typeof songService>;
const mockedPlays = songPlayService as jest.Mocked<typeof songPlayService>;

const pixies = { uid: 'song-p', title: 'Where Is My Mind?', artist: 'Pixies', instrument: ['Guitar'], durationSeconds: null };
const clash = { uid: 'song-c', title: 'London Calling', artist: 'The Clash', instrument: ['Guitar'], durationSeconds: null };
const queen = { uid: 'song-q', title: 'Under Pressure', artist: 'Queen', instrument: ['Guitar'], durationSeconds: 248 };

const noDurationFor = (...uids: string[]) =>
  mockedPlays.markPlayed.mockImplementation(async uid => ({ uid: 'play', noDuration: uids.includes(uid) }) as never);

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  mockedSongs.getAllSongs.mockResolvedValue([pixies, clash, queen] as never);
});

describe('song page', () => {
  test('a song with no duration: says the session entry has no minutes, and Add a duration opens the field', async () => {
    noDurationFor('song-p');
    renderSongs();
    fireEvent.click(await screen.findByText('Where Is My Mind?'));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as played' }));

    expect(await screen.findByText('No duration for this song: the session entry has no minutes.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a duration' }));
    await waitFor(() => expect(screen.getByLabelText('Duration (m:ss)')).toHaveFocus());
  });

  test('a song with a duration: no message', async () => {
    noDurationFor();
    renderSongs();
    fireEvent.click(await screen.findByText('Under Pressure'));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as played' }));

    await waitFor(() => expect(mockedPlays.markPlayed).toHaveBeenCalled());
    expect(screen.queryByText(/No duration/)).not.toBeInTheDocument();
  });
});

describe('Songlist, several selected songs', () => {
  const filterOnGuitar = async () => {
    const option = await screen.findByRole('option', { name: 'No instrument' });
    fireEvent.change(option.closest('select')!, { target: { value: 'Guitar' } });
  };
  const select = async (title: string) =>
    fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(title) }));

  test('one message naming each song without a duration, artist first, each linked to its song', async () => {
    noDurationFor('song-p', 'song-c');
    renderSongs();
    await filterOnGuitar();
    await select('Where Is My Mind');
    await select('London Calling');
    await select('Under Pressure');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as played on Guitar' }));

    const notice = await screen.findByRole('status', { name: 'Songs without a duration' });
    expect(within(notice).getByText('No duration for these songs: their session entries have no minutes.')).toBeInTheDocument();
    const links = within(notice).getAllByRole('link');
    expect(links.map(l => l.textContent)).toEqual(['Pixies — Where Is My Mind?', 'The Clash — London Calling']);
    expect(links[0]).toHaveAttribute('href', '/songs/song-p');
  });

  test('no message when every song has a duration', async () => {
    noDurationFor();
    renderSongs();
    await filterOnGuitar();
    await select('Under Pressure');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as played on Guitar' }));

    await waitFor(() => expect(mockedPlays.markPlayed).toHaveBeenCalled());
    expect(screen.queryByText(/No duration/)).not.toBeInTheDocument();
  });
});

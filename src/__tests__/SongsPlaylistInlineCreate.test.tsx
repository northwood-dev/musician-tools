import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { renderSongs } from '../test/renderSongs';

// Let pending promises + effects settle (the editing-data effect re-seeds the
// playlist selection behind an async getPlays — we must observe the SETTLED DOM,
// not the transient frame before the seed runs).
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });

// Story 10.2: create a playlist on the fly from the song edit form.
// One song so clicking its row opens edit mode (where the playlist picker lives).
jest.mock('../services/songService', () => ({
  songService: {
    getAllSongs: jest.fn().mockResolvedValue([
      { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'], durationSeconds: null },
    ]),
    getSong: jest.fn().mockResolvedValue({}), // story 21.2: CatalogSourceBanner fetches this (renders nothing without sourceCatalog)
    updateSong: jest.fn().mockResolvedValue({ uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] }),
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
    markPlayed: jest.fn().mockResolvedValue({}),
    getLastPlayForInstrument: jest.fn(),
  },
}));

// Real PlaylistConflictError class in the mock so `instanceof` works in Songs.tsx.
jest.mock('../services/playlistService', () => {
  class PlaylistConflictError extends Error {
    existingPlaylist?: unknown;
    constructor(existingPlaylist?: unknown) {
      super('Playlist already exists');
      this.name = 'PlaylistConflictError';
      this.existingPlaylist = existingPlaylist;
    }
  }
  return {
    PlaylistConflictError,
    playlistService: {
      getAllPlaylists: jest.fn().mockResolvedValue([]),
      createPlaylist: jest.fn(),
      updatePlaylist: jest.fn().mockResolvedValue({}),
      // Story 13.1: toggling a playlist in edit mode now persists immediately.
      addSongToPlaylist: jest.fn().mockResolvedValue({}),
      removeSongFromPlaylist: jest.fn().mockResolvedValue({}),
    },
  };
});

import { playlistService, PlaylistConflictError, type Playlist } from '../services/playlistService';
import { songService } from '../services/songService';
import { songPlayService } from '../services/songPlayService';

const mockedPlaylistService = playlistService as jest.Mocked<typeof playlistService>;

const PLACEHOLDER = 'Search, select or create a playlist';


// The picker is the <Combobox> brick (#313): driven like a user would (user-event).
let user: UserEvent;

// Open the edit form for the only song and click into the playlist picker.
async function openPickerAndType(text: string) {
  renderSongs();
  await user.click(await screen.findByText('Alpha')); // row click → edit mode
  const input = await screen.findByPlaceholderText(PLACEHOLDER);
  await user.click(input);
  if (text) await user.type(input, text);
  return input as HTMLInputElement;
}

// Replace the picker's text.
const retype = async (input: HTMLElement, text: string) => {
  await user.clear(input);
  await user.type(input, text);
};

beforeEach(() => {
  user = userEvent.setup();
  localStorage.clear();
  jest.clearAllMocks();
  mockedPlaylistService.getAllPlaylists.mockResolvedValue([]);
  mockedPlaylistService.updatePlaylist.mockResolvedValue({} as Playlist);
  mockedPlaylistService.addSongToPlaylist.mockImplementation(async uid => ({ uid, name: 'Added', songUids: ['song-a'] }));
  mockedPlaylistService.removeSongFromPlaylist.mockImplementation(async uid => ({ uid, name: 'Removed', songUids: [] }));
});

describe('Songs — create a playlist on the fly (story 10.2)', () => {
  test('AC1/AC2/AC3: offers "Create playlist" only for a non-existing, non-empty name', async () => {
    mockedPlaylistService.getAllPlaylists.mockResolvedValue([
      { uid: 'pl-rock', name: 'Rock', songUids: [] },
    ]);
    const input = await openPickerAndType('Jazz');

    // AC1: non-matching name → Create option shown
    expect(await screen.findByText('Create playlist "Jazz"')).toBeInTheDocument();

    // AC2: an existing name (different case) → no Create option
    await retype(input, 'rock');
    await waitFor(() => expect(screen.queryByText(/^Create playlist/)).not.toBeInTheDocument());

    // AC3: whitespace-only → no Create option
    await retype(input, '   ');
    expect(screen.queryByText(/^Create playlist/)).not.toBeInTheDocument();
  });

  test('AC4/AC5: creating adds the current song, shows a selected chip, and does not submit the form', async () => {
    mockedPlaylistService.createPlaylist.mockResolvedValue({ uid: 'pl-new', name: 'Jazz', songUids: ['song-a'] });
    await openPickerAndType('Jazz');

    await user.click(await screen.findByText('Create playlist "Jazz"'));

    await waitFor(() =>
      expect(mockedPlaylistService.createPlaylist).toHaveBeenCalledWith({ name: 'Jazz', songUids: ['song-a'] }),
    );
    // AC5: appears as a selected chip (titled with the playlist name)
    await waitFor(() => expect(screen.getByTitle('Jazz')).toBeInTheDocument());
    // not submitted → the song was not saved
    expect(songService.updateSong).not.toHaveBeenCalled();
  });

  test('AC7: with no playlists yet, typing a name still lets you create the first one', async () => {
    mockedPlaylistService.getAllPlaylists.mockResolvedValue([]);
    mockedPlaylistService.createPlaylist.mockResolvedValue({ uid: 'pl-1', name: 'Favourites', songUids: ['song-a'] });

    await openPickerAndType('Favourites');
    await user.click(await screen.findByText('Create playlist "Favourites"'));

    await waitFor(() =>
      expect(mockedPlaylistService.createPlaylist).toHaveBeenCalledWith({ name: 'Favourites', songUids: ['song-a'] }),
    );
  });

  test('AC8: a 409 adds the song to the existing playlist, and it STAYS selected (no reseed clobber)', async () => {
    // A non-empty catalog (that does NOT contain the typed name) so the seed effect
    // locks; the 409 returns an existing playlist that does NOT contain the song.
    mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-other', name: 'Other', songUids: [] }]);
    mockedPlaylistService.createPlaylist.mockRejectedValue(
      new PlaylistConflictError({ uid: 'pl-existing', name: 'Jazz', songUids: [] }),
    );
    mockedPlaylistService.addSongToPlaylist.mockResolvedValue({ uid: 'pl-existing', name: 'Jazz', songUids: ['song-a'] });
    await openPickerAndType('Jazz');

    await user.click(await screen.findByText('Create playlist "Jazz"'));

    // The song really joins the playlist, then it becomes a selected chip and survives
    // the seed effect that re-fires when `playlists` is updated.
    await waitFor(() => expect(mockedPlaylistService.addSongToPlaylist).toHaveBeenCalledWith('pl-existing', 'song-a'));
    expect(await screen.findByTitle('Jazz')).toBeInTheDocument();
    await settle();
    expect(screen.getByTitle('Jazz')).toBeInTheDocument(); // still there after the reseed
    expect(screen.queryByText("Couldn't create the playlist.")).not.toBeInTheDocument();
  });

  test('a 409 whose add fails shows no chip, says so, and lists the playlist for a retry', async () => {
    mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-other', name: 'Other', songUids: [] }]);
    mockedPlaylistService.createPlaylist.mockRejectedValue(
      new PlaylistConflictError({ uid: 'pl-existing', name: 'Jazz', songUids: [] }),
    );
    mockedPlaylistService.addSongToPlaylist.mockRejectedValue(new Error('offline'));
    await openPickerAndType('Jazz');

    await user.click(await screen.findByText('Create playlist "Jazz"'));

    expect(await screen.findByText("Couldn't update the playlist.")).toBeInTheDocument();
    expect(screen.queryByTitle('Jazz')).not.toBeInTheDocument();
    // The list closed on the pick (#313); reopened, it offers the playlist for a retry.
    await user.clear(screen.getByPlaceholderText(PLACEHOLDER));
    expect(await screen.findByRole('option', { name: 'Jazz' })).toBeInTheDocument();
  });

  test('a 409 without the existing playlist says the create failed', async () => {
    mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-other', name: 'Other', songUids: [] }]);
    mockedPlaylistService.createPlaylist.mockRejectedValue(new PlaylistConflictError(undefined));
    await openPickerAndType('Jazz');

    await user.click(await screen.findByText('Create playlist "Jazz"'));

    expect(await screen.findByText("Couldn't create the playlist.")).toBeInTheDocument();
    expect(mockedPlaylistService.addSongToPlaylist).not.toHaveBeenCalled();
    expect(screen.queryByTitle('Jazz')).not.toBeInTheDocument();
  });

  test('AC10: creating on the fly keeps a pending toggle of an existing playlist', async () => {
    // 'Keep' exists but does not contain the song; the user toggles it ON (unsaved),
    // then creates a new playlist on the fly — 'Keep' must remain selected.
    mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-keep', name: 'Keep', songUids: [] }]);
    mockedPlaylistService.createPlaylist.mockResolvedValue({ uid: 'pl-new', name: 'New set', songUids: ['song-a'] });
    mockedPlaylistService.addSongToPlaylist.mockResolvedValue({ uid: 'pl-keep', name: 'Keep', songUids: ['song-a'] });

    const input = await openPickerAndType('');
    await user.click(await screen.findByRole('option', { name: 'Keep' })); // toggle it ON
    await waitFor(() => expect(screen.getByTitle('Keep')).toBeInTheDocument());

    await user.click(input);
    await user.type(input, 'New set');
    await user.click(await screen.findByText('Create playlist "New set"'));

    // Both survive the seed effect that re-fires on the new `playlists` value.
    expect(await screen.findByTitle('New set')).toBeInTheDocument();
    await settle();
    expect(screen.getByTitle('New set')).toBeInTheDocument();
    expect(screen.getByTitle('Keep')).toBeInTheDocument(); // pending toggle not clobbered
  });

  test('AC9: a non-conflict failure shows a toast and does not add a chip', async () => {
    mockedPlaylistService.createPlaylist.mockRejectedValue(new Error('network down'));
    await openPickerAndType('Jazz');

    await user.click(await screen.findByText('Create playlist "Jazz"'));

    expect(await screen.findByText("Couldn't create the playlist.")).toBeInTheDocument();
    expect(screen.queryByTitle('Jazz')).not.toBeInTheDocument(); // no playlist chip added
  });

  test('10-2 deferred: a rapid double-trigger fires createPlaylist only once (in-flight guard)', async () => {
    // Hold createPlaylist pending so the 2nd click lands while the 1st is in flight.
    let resolveCreate!: (v: Playlist) => void;
    mockedPlaylistService.createPlaylist.mockImplementation(
      () => new Promise<Playlist>((r) => { resolveCreate = r; }),
    );
    await openPickerAndType('Jazz');

    const createOption = await screen.findByText('Create playlist "Jazz"');
    // Two clicks in the same tick: the 2nd lands before the 1st resolves → must be a no-op.
    await act(async () => {
      fireEvent.click(createOption);
      fireEvent.click(createOption);
    });

    expect(mockedPlaylistService.createPlaylist).toHaveBeenCalledTimes(1);

    await act(async () => { resolveCreate({ uid: 'pl-new', name: 'Jazz', songUids: ['song-a'] }); });
    await settle();
  });

  test('AC11: keyboard — ArrowDown to the Create option + Enter selects it without submitting', async () => {
    mockedPlaylistService.createPlaylist.mockResolvedValue({ uid: 'pl-kbd', name: 'Blues', songUids: ['song-a'] });
    const input = await openPickerAndType('Blues');

    expect(input).toHaveFocus();
    await user.keyboard('{ArrowDown}'); // highlight the Create option (the only row)
    await user.keyboard('{Enter}');     // select without submitting

    await waitFor(() =>
      expect(mockedPlaylistService.createPlaylist).toHaveBeenCalledWith({ name: 'Blues', songUids: ['song-a'] }),
    );
    expect(songService.updateSong).not.toHaveBeenCalled();
  });

  describe('#59: reopening a song right after a change', () => {
    // The list reload that follows leaving the form hasn't answered yet: the selection can
    // only come from what the page kept of the server's answer.
    const reopenAlphaBeforeTheListReloads = async () => {
      mockedPlaylistService.getAllPlaylists.mockReturnValue(new Promise(() => {}));
      await user.click(screen.getByRole('button', { name: 'Back to Songlist' }));
      await user.click(await screen.findByText('Alpha'));
      await screen.findByPlaceholderText(PLACEHOLDER);
      await settle();
    };

    test('a playlist just selected is still selected', async () => {
      mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-keep', name: 'Keep', songUids: [] }]);
      mockedPlaylistService.addSongToPlaylist.mockResolvedValue({ uid: 'pl-keep', name: 'Keep', songUids: ['song-a'] });
      await openPickerAndType('');
      await user.click(await screen.findByRole('option', { name: 'Keep' }));
      await screen.findByTitle('Keep');
      await settle();

      await reopenAlphaBeforeTheListReloads();

      expect(screen.getByTitle('Keep')).toBeInTheDocument();
    });

    test('a playlist just unselected is still unselected', async () => {
      mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-keep', name: 'Keep', songUids: ['song-a'] }]);
      mockedPlaylistService.removeSongFromPlaylist.mockResolvedValue({ uid: 'pl-keep', name: 'Keep', songUids: [] });
      await openPickerAndType('');
      await user.click(await screen.findByTitle('Keep'));
      await waitFor(() => expect(screen.queryByTitle('Keep')).not.toBeInTheDocument());
      await settle();

      await reopenAlphaBeforeTheListReloads();

      expect(screen.queryByTitle('Keep')).not.toBeInTheDocument();
    });

    test('a failed change is rolled back and says so', async () => {
      mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-keep', name: 'Keep', songUids: [] }]);
      mockedPlaylistService.addSongToPlaylist.mockRejectedValue(new Error('offline'));
      await openPickerAndType('');

      await user.click(await screen.findByRole('option', { name: 'Keep' }));

      expect(await screen.findByText("Couldn't update the playlist.")).toBeInTheDocument();
      expect(screen.queryByTitle('Keep')).not.toBeInTheDocument();
    });
  });

  describe('#55: an answer landing while another song is open, or the same one reopened', () => {
    const backToSonglist = () => user.click(screen.getByRole('button', { name: 'Back to Songlist' }));
    const openBeta = async () => {
      await backToSonglist();
      await user.click(await screen.findByText('Beta'));
      await screen.findByDisplayValue('Beta');
      await settle();
    };

    beforeEach(() => {
      (songService.getAllSongs as jest.Mock).mockResolvedValue([
        { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'], durationSeconds: null },
        { uid: 'song-b', title: 'Beta', artist: 'B', instrument: ['Guitar'], durationSeconds: null },
      ]);
      mockedPlaylistService.getAllPlaylists.mockResolvedValue([{ uid: 'pl-other', name: 'Side set', songUids: [] }]);
    });

    afterEach(() => {
      (songService.getAllSongs as jest.Mock).mockResolvedValue([
        { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'], durationSeconds: null },
      ]);
    });

    test('a 409 add answering after a switch leaves no chip on the other song', async () => {
      mockedPlaylistService.createPlaylist.mockRejectedValue(
        new PlaylistConflictError({ uid: 'pl-existing', name: 'Jazz', songUids: [] }),
      );
      let finishAdd: (value: Playlist) => void = () => {};
      mockedPlaylistService.addSongToPlaylist.mockReturnValue(new Promise(resolve => { finishAdd = resolve; }));
      await openPickerAndType('Jazz');
      await user.click(await screen.findByText('Create playlist "Jazz"'));
      await waitFor(() => expect(mockedPlaylistService.addSongToPlaylist).toHaveBeenCalled());

      await openBeta();
      await act(async () => { finishAdd({ uid: 'pl-existing', name: 'Jazz', songUids: ['song-a'] }); });

      expect(screen.queryByTitle('Jazz')).not.toBeInTheDocument();
    });

    test('a create answering after a switch leaves no chip on the other song', async () => {
      let finishCreate: (value: Playlist) => void = () => {};
      mockedPlaylistService.createPlaylist.mockReturnValue(new Promise(resolve => { finishCreate = resolve; }));
      await openPickerAndType('Jazz');
      await user.click(await screen.findByText('Create playlist "Jazz"'));
      await waitFor(() => expect(mockedPlaylistService.createPlaylist).toHaveBeenCalled());

      await openBeta();
      await act(async () => { finishCreate({ uid: 'pl-new', name: 'Jazz', songUids: ['song-a'] }); });

      expect(screen.queryByTitle('Jazz')).not.toBeInTheDocument();
    });

    test('selecting then reopening before the answer still ends selected', async () => {
      let finishAdd: (value: Playlist) => void = () => {};
      mockedPlaylistService.addSongToPlaylist.mockReturnValue(new Promise(resolve => { finishAdd = resolve; }));
      await openPickerAndType('');
      await user.click(await screen.findByRole('option', { name: 'Side set' }));
      await screen.findByTitle('Side set');

      mockedPlaylistService.getAllPlaylists.mockReturnValue(new Promise(() => {}));
      await backToSonglist();
      await user.click(await screen.findByText('Alpha'));
      await screen.findByPlaceholderText(PLACEHOLDER);
      await settle();
      await act(async () => { finishAdd({ uid: 'pl-other', name: 'Side set', songUids: ['song-a'] }); });

      expect(screen.getByTitle('Side set')).toBeInTheDocument();
    });

    test('selecting a playlist does not reload the song history', async () => {
      mockedPlaylistService.addSongToPlaylist.mockResolvedValue({ uid: 'pl-other', name: 'Side set', songUids: ['song-a'] });
      await openPickerAndType('');
      await settle();
      const callsBefore = (songPlayService.getPlays as jest.Mock).mock.calls.length;

      await user.click(await screen.findByRole('option', { name: 'Side set' }));
      await screen.findByTitle('Side set');
      await settle();

      expect((songPlayService.getPlays as jest.Mock).mock.calls.length).toBe(callsBefore);
    });
  });
});

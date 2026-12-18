import { act, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderSongs } from '../test/renderSongs';

jest.mock('../services/songService', () => ({
  songService: {
    getAllSongs: jest.fn().mockResolvedValue([
      { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] },
      { uid: 'song-b', title: 'Beta', artist: 'B', instrument: ['Guitar'] },
    ]),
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
    markPlayed: jest.fn().mockResolvedValue({}),
    getLastPlayForInstrument: jest.fn(),
  },
}));

jest.mock('../services/playlistService', () => ({
  ...jest.requireActual('../services/playlistService'),
  playlistService: {
    getAllPlaylists: jest.fn(),
    addSongToPlaylist: jest.fn(),
    createPlaylist: jest.fn(),
  },
}));

import { playlistService, PlaylistConflictError } from '../services/playlistService';
import { songService } from '../services/songService';

const mockedPlaylists = playlistService as jest.Mocked<typeof playlistService>;
const mockedSongs = songService as jest.Mocked<typeof songService>;
const songs = [
  { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] },
  { uid: 'song-b', title: 'Beta', artist: 'B', instrument: ['Guitar'] },
];

const selectSong = async (label: string) => {
  fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(label) }));
};

// #360: Add to playlist opens a window, named for the songs it adds ("Add 1 song to playlists").
const playlistWindow = () => screen.queryByRole('dialog', { name: /to playlists$/ });
const openPicker = async () => {
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Add to playlist' }));
  await screen.findByRole('dialog', { name: /to playlists$/ });
};

// #360: a filter over a list of checkboxes, each named for its playlist.
const playlistField = () => screen.getByRole('textbox', { name: 'Filter or create a playlist' });
const playlistBox = (name: string) => within(playlistWindow()!).getByRole('checkbox', { name: new RegExp(`^${name}`) });
const pickPlaylist = async (name: string) => {
  await userEvent.setup().click(playlistBox(name));
};
// The window's own Add to playlist (the button behind it, of the same name, opened it).
const addButton = () => within(playlistWindow()!).getByRole('button', { name: 'Add to playlist' });
const isPicked = (name: string) => (playlistBox(name) as HTMLInputElement).checked;

const pickWarmups = async () => {
  renderSongs();
  await selectSong('Alpha');
  await openPicker();
  await pickPlaylist('Warmups');
};

const expectPickerClosedAndBlank = async () => {
  expect(playlistWindow()).not.toBeInTheDocument();
  await openPicker();
  expect(isPicked('Warmups')).toBe(false);
};

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  mockedPlaylists.getAllPlaylists.mockResolvedValue([
    { uid: 'p1', name: 'Warmups', songUids: [] },
    { uid: 'p2', name: 'Gig set', songUids: [] },
  ] as never);
  mockedPlaylists.addSongToPlaylist.mockResolvedValue(undefined as never);
  mockedSongs.getAllSongs.mockResolvedValue(songs as never);
});

// #46's cases (the selection emptied while the picker is open: deselected, select-all, deleted)
// went with #360: the window is modal, the page behind it can't be used while it is open.

describe('#47: closing the picker without adding clears its checkmarks', () => {
  test('Cancel clears the checkmarks', async () => {
    await pickWarmups();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await expectPickerClosedAndBlank();
  });

  test('✕ clears the checkmarks', async () => {
    await pickWarmups();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await expectPickerClosedAndBlank();
  });

  test('a successful Add closes the picker, clears its checkmarks and keeps the songs selected', async () => {
    await pickWarmups();

    fireEvent.click(addButton());

    await waitFor(() => expect(playlistWindow()).not.toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: /Alpha/ })).toBeChecked();
    await expectPickerClosedAndBlank();
  });

  test('a failed Add keeps the window open with its ticks and says so inside it', async () => {
    mockedPlaylists.addSongToPlaylist.mockRejectedValue(new Error('boom'));
    await pickWarmups();

    fireEvent.click(addButton());

    // In the window: the page's banner would sit under it (#360).
    expect(await within(playlistWindow()!).findByText("Couldn't add to the playlists. Try again.")).toBeInTheDocument();
    expect(isPicked('Warmups')).toBe(true);
  });
});

describe('#33: a selection restored by the browser', () => {
  const restoreSelection = (uids: string[]) => localStorage.setItem('songsSelectedUids', JSON.stringify(uids));

  test('after a reload the songs stay selected and the picker is closed and blank', async () => {
    restoreSelection(['song-a']);
    renderSongs();

    expect(await screen.findByText('1 song selected')).toBeInTheDocument();
    await expectPickerClosedAndBlank();
  });

  test('a song that no longer exists leaves the selection', async () => {
    restoreSelection(['song-a', 'ghost']);
    renderSongs();

    expect(await screen.findByText('1 song selected')).toBeInTheDocument();
    await openPicker();
    await pickPlaylist('Warmups');
    fireEvent.click(addButton());

    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalled());
    expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledTimes(1);
    expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p1', 'song-a');
  });

  test('a failed load of the songlist keeps the restored selection', async () => {
    restoreSelection(['song-a']);
    mockedSongs.getAllSongs.mockRejectedValue(new Error('boom'));
    renderSongs();

    await waitFor(() => expect(mockedSongs.getAllSongs).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });

    expect(JSON.parse(localStorage.getItem('songsSelectedUids') as string)).toEqual(['song-a']);
  });
});

test('Cancel and ✕ are disabled while Add is running', async () => {
  let finishAdd: (value?: never) => void = () => {};
  mockedPlaylists.addSongToPlaylist.mockReturnValue(new Promise<never>(resolve => { finishAdd = resolve as never; }));
  await pickWarmups();

  fireEvent.click(addButton());

  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled());
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  await act(async () => { finishAdd(); });
});

describe('#90: the window says when playlists are loading, failed or empty', () => {
  const selectAlphaAndOpen = async () => {
    renderSongs();
    await selectSong('Alpha');
    await openPicker();
  };

  test('while they load, the button works and the window says so', async () => {
    mockedPlaylists.getAllPlaylists.mockReturnValue(new Promise(() => {}));

    renderSongs();
    await selectSong('Alpha');

    expect(await screen.findByRole('button', { name: 'Add to playlist' })).toBeEnabled();
    await openPicker();
    await userEvent.setup().click(playlistField());
    expect(screen.getByText('Loading playlists…')).toBeInTheDocument();
  });

  test('when they fail to load, the window says so, and Retry shows them', async () => {
    mockedPlaylists.getAllPlaylists.mockRejectedValue(new Error('network'));

    await selectAlphaAndOpen();
    await userEvent.setup().click(playlistField());
    expect(await screen.findByText("Couldn't load your playlists")).toBeInTheDocument();

    mockedPlaylists.getAllPlaylists.mockResolvedValue([{ uid: 'p1', name: 'Warmups', songUids: [] }] as never);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await within(playlistWindow()!).findByRole('checkbox', { name: /^Warmups/ })).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your playlists")).not.toBeInTheDocument();
    await pickPlaylist('Warmups');
    expect(isPicked('Warmups')).toBe(true);
  });

  test('with no playlist yet, the list invites to type a name to create the first (#360)', async () => {
    mockedPlaylists.getAllPlaylists.mockResolvedValue([] as never);

    await selectAlphaAndOpen();
    await userEvent.setup().click(playlistField());

    expect(await screen.findByText('Type a name to create your first playlist')).toBeInTheDocument();
  });

  test('the window open while they load shows them as soon as they arrive', async () => {
    const answers: ((l: unknown) => void)[] = [];
    mockedPlaylists.getAllPlaylists.mockImplementation(() => new Promise(r => { answers.push(r); }) as never);

    await selectAlphaAndOpen();
    await userEvent.setup().click(playlistField());
    expect(screen.getByText('Loading playlists…')).toBeInTheDocument();

    await act(async () => { answers.forEach(answer => answer([{ uid: 'p1', name: 'Warmups', songUids: [] }])); });

    await pickPlaylist('Warmups');
    expect(isPicked('Warmups')).toBe(true);
    expect(screen.queryByText('Loading playlists…')).not.toBeInTheDocument();
  });

  test('a Retry that fails again keeps the failure message', async () => {
    mockedPlaylists.getAllPlaylists.mockRejectedValue(new Error('network'));
    await selectAlphaAndOpen();
    await userEvent.setup().click(playlistField());
    await screen.findByText("Couldn't load your playlists");

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText("Couldn't load your playlists")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(mockedPlaylists.getAllPlaylists.mock.calls.length).toBeGreaterThan(1);
  });
});

// A click on the window's backdrop: the <dialog> element itself, pressed and released there.
const clickBackdrop = () => {
  const dialog = playlistWindow()!;
  fireEvent.mouseDown(dialog); fireEvent.mouseUp(dialog); fireEvent.click(dialog);
};

describe('#135: the Add to playlist window closes like its ✕ on a click outside it and on Escape', () => {
  test('a click on the backdrop closes it and drops the picked playlists', async () => {
    await pickWarmups();
    clickBackdrop();
    await expectPickerClosedAndBlank();
  });

  test('Escape closes it and puts focus back on the Add to playlist button', async () => {
    await pickWarmups();
    fireEvent.keyDown(playlistWindow()!, { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add to playlist' })).toHaveFocus());
    await expectPickerClosedAndBlank();
  });

  test('while the add runs, an outside click and Escape leave it open', async () => {
    mockedPlaylists.addSongToPlaylist.mockReturnValue(new Promise(() => {}) as never);
    await pickWarmups();
    fireEvent.click(addButton());

    clickBackdrop();
    fireEvent.keyDown(playlistWindow()!, { key: 'Escape' });
    expect(playlistWindow()).toBeInTheDocument();
  });

  test('the button says it opens a window, named for the songs it adds', async () => {
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');
    expect(await screen.findByRole('button', { name: 'Add to playlist' })).toHaveAttribute('aria-haspopup', 'dialog');
    await openPicker();
    expect(screen.getByRole('dialog', { name: 'Add 2 songs to playlists' })).toBeInTheDocument();
    expect(playlistField()).toHaveFocus();
  });
});

describe('#360: a playlist created from the window', () => {
  const typeName = async (name: string) => {
    renderSongs();
    await selectSong('Alpha');
    await openPicker();
    const user = userEvent.setup();
    await user.type(playlistField(), name);
    await user.click(await screen.findByRole('button', { name: `+ Create playlist "${name}"` }));
  };

  test('is created empty, picked, and Add puts the selection in it', async () => {
    mockedPlaylists.createPlaylist.mockResolvedValue({ uid: 'p9', name: 'Jazz night', songUids: [] } as never);
    await typeName('Jazz night');

    expect(mockedPlaylists.createPlaylist).toHaveBeenCalledWith({ name: 'Jazz night', songUids: [] });
    await waitFor(() => expect(isPicked('Jazz night')).toBe(true));
    fireEvent.click(addButton());
    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p9', 'song-a'));
  });

  test('a name the list did not know yet (409) picks the playlist already named so', async () => {
    mockedPlaylists.createPlaylist.mockRejectedValue(new PlaylistConflictError({ uid: 'p7', name: 'Jazz night', songUids: [] }));
    await typeName('Jazz night');

    await waitFor(() => expect(isPicked('Jazz night')).toBe(true));
    fireEvent.click(addButton());
    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p7', 'song-a'));
  });

  test('Cancel leaves the created playlist created (decision 2)', async () => {
    mockedPlaylists.createPlaylist.mockResolvedValue({ uid: 'p9', name: 'Jazz night', songUids: [] } as never);
    await typeName('Jazz night');
    await waitFor(() => expect(isPicked('Jazz night')).toBe(true));

    fireEvent.click(within(playlistWindow()!).getByRole('button', { name: 'Cancel' }));
    expect(playlistWindow()).not.toBeInTheDocument();
    expect(mockedPlaylists.addSongToPlaylist).not.toHaveBeenCalled();
    await openPicker();
    expect(isPicked('Jazz night')).toBe(false); // still listed, not ticked
  });

  test('a failed create says so inside the window and ticks nothing', async () => {
    mockedPlaylists.createPlaylist.mockRejectedValue(new Error('boom'));
    await typeName('Jazz night');

    expect(await within(playlistWindow()!).findByText("Couldn't create the playlist.")).toBeInTheDocument();
    expect(within(playlistWindow()!).queryByRole('checkbox', { name: /^Jazz night/ })).toBeNull();
  });
});

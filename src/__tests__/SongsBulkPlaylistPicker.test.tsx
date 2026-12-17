import { act, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderSongs } from '../test/renderSongs';
import { pressOutside } from '../test/pressOutside';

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
import { bulkAction } from '../test/bulkAction';

const mockedPlaylists = playlistService as jest.Mocked<typeof playlistService>;
const mockedSongs = songService as jest.Mocked<typeof songService>;
const songs = [
  { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] },
  { uid: 'song-b', title: 'Beta', artist: 'B', instrument: ['Guitar'] },
];

const selectSong = async (label: string) => {
  fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(label) }));
};

const openPicker = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Add to playlist' }));
  await screen.findByText('Select playlists');
};

// #360: playlists are picked by typing in the panel's <Combobox> (driven like a user, with
// user-event); a pick shows as a pill, "Remove {name}".
const playlistField = () => screen.getByRole('combobox', { name: 'Playlists to add to' });
const pickPlaylist = async (name: string) => {
  const user = userEvent.setup();
  await user.click(playlistField());
  await user.click(await screen.findByRole('option', { name }));
};
const isPicked = (name: string) => screen.queryByRole('button', { name: `Remove ${name}` }) !== null;

const pickWarmups = async () => {
  renderSongs();
  await selectSong('Alpha');
  await openPicker();
  await pickPlaylist('Warmups');
};

const expectPickerClosedAndBlank = async () => {
  expect(screen.queryByText('Select playlists')).not.toBeInTheDocument();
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

describe('#46: the picker resets when the selection becomes empty', () => {
  test('deselecting every song closes the picker and clears its checkmarks', async () => {
    await pickWarmups();

    await selectSong('Alpha');
    await selectSong('Beta');

    await screen.findByRole('button', { name: 'Add to playlist' });
    await expectPickerClosedAndBlank();
  });

  test('clearing the selection with select-all does the same', async () => {
    renderSongs();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select all' }));
    await openPicker();
    await pickPlaylist('Warmups');

    expect(screen.getByRole('checkbox', { name: 'Select all' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    await selectSong('Beta');

    await screen.findByRole('button', { name: 'Add to playlist' });
    await expectPickerClosedAndBlank();
  });

  test('deleting the selected songs does the same', async () => {
    await pickWarmups();

    // A click on Actions is first a press outside the panel (focus sits in its field since #360).
    await pressOutside(screen.getByRole('button', { name: 'Actions' }));
    await bulkAction('Delete selected');
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Alpha')).not.toBeInTheDocument());
    await selectSong('Beta');

    await screen.findByRole('button', { name: 'Add to playlist' });
    await expectPickerClosedAndBlank();
  });

  test('deleting the only selected song from its form does the same', async () => {
    await pickWarmups();

    fireEvent.click(screen.getByText('Alpha'));
    fireEvent.click(await screen.findByRole('button', { name: /^Delete/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Alpha')).not.toBeInTheDocument());
    await selectSong('Beta');

    await screen.findByRole('button', { name: 'Add to playlist' });
    await expectPickerClosedAndBlank();
  });
});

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

  test('a second click on Add to playlist clears the checkmarks', async () => {
    await pickWarmups();

    fireEvent.click(screen.getByRole('button', { name: 'Add to playlist' }));

    await expectPickerClosedAndBlank();
  });

  test('changing the selection keeps the picker and Add applies to the current songs', async () => {
    await pickWarmups();

    await selectSong('Beta');

    expect(isPicked('Warmups')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledTimes(2));
    expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p1', 'song-a');
    expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p1', 'song-b');
  });

  test('a successful Add closes the picker, clears its checkmarks and keeps the songs selected', async () => {
    await pickWarmups();

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(screen.queryByText('Select playlists')).not.toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: /Alpha/ })).toBeChecked();
    await expectPickerClosedAndBlank();
  });

  test('a failed Add keeps the picker open with its checkmarks and shows the error', async () => {
    mockedPlaylists.addSongToPlaylist.mockRejectedValue(new Error('boom'));
    await pickWarmups();

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('Error while adding to playlists')).toBeInTheDocument();
    expect(screen.getByText('Select playlists')).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalled());
    expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledTimes(1);
    expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p1', 'song-a');
  });

  test('deselecting the last real song resets the picker even with a stale uid restored', async () => {
    restoreSelection(['song-a', 'ghost']);
    renderSongs();
    await openPicker();
    await pickPlaylist('Warmups');

    await selectSong('Alpha');
    await selectSong('Beta');

    await screen.findByRole('button', { name: 'Add to playlist' });
    await expectPickerClosedAndBlank();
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

  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled());
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  await act(async () => { finishAdd(); });
});

describe('#90: the panel says when playlists are loading, failed or empty', () => {
  const selectAlphaAndOpen = async () => {
    renderSongs();
    await selectSong('Alpha');
    await openPicker();
  };

  test('while they load, the button works and the panel says so', async () => {
    mockedPlaylists.getAllPlaylists.mockReturnValue(new Promise(() => {}));

    renderSongs();
    await selectSong('Alpha');

    expect(await screen.findByRole('button', { name: 'Add to playlist' })).toBeEnabled();
    await openPicker();
    await userEvent.setup().click(playlistField());
    expect(screen.getByText('Loading playlists…')).toBeInTheDocument();
  });

  test('when they fail to load, the panel says so, and Retry shows them', async () => {
    mockedPlaylists.getAllPlaylists.mockRejectedValue(new Error('network'));

    await selectAlphaAndOpen();
    await userEvent.setup().click(playlistField());
    expect(await screen.findByText("Couldn't load your playlists")).toBeInTheDocument();

    mockedPlaylists.getAllPlaylists.mockResolvedValue([{ uid: 'p1', name: 'Warmups', songUids: [] }] as never);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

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

  test('the panel open while they load shows them as soon as they arrive', async () => {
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

describe('#135: the Add to playlist menu closes like its ✕ on an outside click and on Escape', () => {
  test('an outside click closes it and drops the ticked playlists', async () => {
    await pickWarmups();
    await pressOutside(screen.getByText('Beta'));
    await expectPickerClosedAndBlank();
  });

  test('picking a playlist in its list leaves it open (#360: the list is drawn outside the panel)', async () => {
    renderSongs();
    await selectSong('Alpha');
    await openPicker();
    await pickPlaylist('Warmups');
    expect(screen.getByText('Select playlists')).toBeInTheDocument();
  });

  test('Escape closes it and puts focus back on the Add to playlist button', async () => {
    await pickWarmups();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add to playlist' })).toHaveFocus());
    await expectPickerClosedAndBlank();
  });

  test('while the add runs, an outside click and Escape leave it open', async () => {
    mockedPlaylists.addSongToPlaylist.mockReturnValue(new Promise(() => {}) as never);
    await pickWarmups();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await pressOutside(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getByText('Select playlists')).toBeInTheDocument();
  });

  test('the button says whether its menu is open', async () => {
    renderSongs();
    await selectSong('Alpha');
    const button = await screen.findByRole('button', { name: 'Add to playlist' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await openPicker();
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('#360: a playlist created from the panel', () => {
  const typeName = async (name: string) => {
    renderSongs();
    await selectSong('Alpha');
    await openPicker();
    const user = userEvent.setup();
    await user.type(playlistField(), name);
    await user.click(await screen.findByRole('option', { name: `Create playlist "${name}"` }));
  };

  test('is created empty, picked, and Add puts the selection in it', async () => {
    mockedPlaylists.createPlaylist.mockResolvedValue({ uid: 'p9', name: 'Jazz night', songUids: [] } as never);
    await typeName('Jazz night');

    expect(mockedPlaylists.createPlaylist).toHaveBeenCalledWith({ name: 'Jazz night', songUids: [] });
    await waitFor(() => expect(isPicked('Jazz night')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p9', 'song-a'));
  });

  test('a name the list did not know yet (409) picks the playlist already named so', async () => {
    mockedPlaylists.createPlaylist.mockRejectedValue(new PlaylistConflictError({ uid: 'p7', name: 'Jazz night', songUids: [] }));
    await typeName('Jazz night');

    await waitFor(() => expect(isPicked('Jazz night')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mockedPlaylists.addSongToPlaylist).toHaveBeenCalledWith('p7', 'song-a'));
  });

  test('a failed create says so and picks nothing', async () => {
    mockedPlaylists.createPlaylist.mockRejectedValue(new Error('boom'));
    await typeName('Jazz night');

    expect(await screen.findByText('Could not create playlist')).toBeInTheDocument();
    expect(isPicked('Jazz night')).toBe(false);
  });
});

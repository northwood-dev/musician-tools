import { screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';
import { chooseOption } from '../test/chooseOption';

jest.mock('../services/songService', () => ({
  SongsGoneError: class extends Error {},
  songService: {
    getAllSongs: jest.fn(),
    getSong: jest.fn().mockResolvedValue({}),
    updateSong: jest.fn().mockResolvedValue({}),
    createSong: jest.fn().mockResolvedValue({}),
    deleteSong: jest.fn().mockResolvedValue(undefined),
    addInstrumentToSongs: jest.fn(),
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
  playlistService: { getAllPlaylists: jest.fn().mockResolvedValue([]), addSongToPlaylist: jest.fn() },
}));

import { songService, SongsGoneError } from '../services/songService';
import { pressOutside } from '../test/pressOutside';
import { bulkAction } from '../test/bulkAction';

const mockedSongs = songService as jest.Mocked<typeof songService>;

// Imported from the Catalog before #34: no instrument.
const alpha = { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: null };
const beta = { uid: 'song-b', title: 'Beta', artist: 'B', instrument: null };

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  mockedSongs.getAllSongs.mockResolvedValue([alpha, beta] as never);
});

const selectSong = async (label: string) => {
  fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(label) }));
};
// The Song's instrument filter, in the sidebar.
const filterOnInstrument = async (instrument: string) =>
  chooseOption(await screen.findByRole('combobox', { name: "Song's instrument" }), instrument);
const filterOnNoInstrument = () => filterOnInstrument('No instrument');
const search = (text: string) =>
  fireEvent.change(screen.getByPlaceholderText('Search by artist, title, or album…'), { target: { value: text } });
// The add settles a promise after the click (the request, then the panel closing and the
// toast), so the click runs inside an async act that lets it finish.
const setInstrument = async (instrument: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));
  await chooseOption(await screen.findByRole('combobox', { name: 'Instrument to add' }), instrument);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })); });
};

describe('#71: Set instrument adds an instrument to the selected songs', () => {
  test('catching up imported songs: filter, select, add Bass; they leave the No instrument view', async () => {
    mockedSongs.addInstrumentToSongs.mockResolvedValue({
      added: 2,
      alreadyHad: 0,
      songs: [{ ...alpha, instrument: ['Bass'] }, { ...beta, instrument: ['Bass'] }],
    } as never);
    renderSongs();
    await filterOnNoInstrument();
    await selectSong('Alpha');
    await selectSong('Beta');

    await setInstrument('Bass');

    expect(mockedSongs.addInstrumentToSongs).toHaveBeenCalledWith(['song-a', 'song-b'], 'Bass');
    expect(await screen.findByText('Bass added to 2 songs.')).toBeInTheDocument();
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
    expect(screen.queryByText('Beta')).not.toBeInTheDocument();
    expect(screen.queryByText(/songs? selected/)).not.toBeInTheDocument();
  });

  test('the message counts the songs that already had it', async () => {
    mockedSongs.addInstrumentToSongs.mockResolvedValue({
      added: 1,
      alreadyHad: 1,
      songs: [{ ...alpha, instrument: ['Bass'] }, { ...beta, instrument: ['Guitar', 'Bass'] }],
    } as never);
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');

    await setInstrument('Bass');

    expect(await screen.findByText('Bass added to 1 song. 1 already had it.')).toBeInTheDocument();
  });

  test('Cancel closes the panel and sends nothing', async () => {
    renderSongs();
    await selectSong('Alpha');

    fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('combobox', { name: 'Instrument to add' })).not.toBeInTheDocument();
    expect(mockedSongs.addInstrumentToSongs).not.toHaveBeenCalled();
    expect(screen.getByText(/1 song selected/)).toBeInTheDocument();
  });
});

describe('#96: Set instrument refuses empty input and fails cleanly', () => {
  test('Add is disabled until an instrument is chosen', async () => {
    renderSongs();
    await selectSong('Alpha');

    fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));

    expect(await screen.findByRole('button', { name: 'Add' })).toBeDisabled();
    await chooseOption(screen.getByRole('combobox', { name: 'Instrument to add' }), 'Bass');
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  test('a failure says so, keeps the panel open and the selection, and changes no row', async () => {
    mockedSongs.addInstrumentToSongs.mockRejectedValue(new Error('network'));
    renderSongs();
    await filterOnNoInstrument();
    await selectSong('Alpha');

    await setInstrument('Bass');

    expect(await screen.findByText("Couldn't set the instrument. The songs are still selected.")).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toHaveTextContent('Bass');
    expect(screen.getByText(/1 song selected/)).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument(); // still without an instrument
  });

  test('Add is disabled while the request runs', async () => {
    mockedSongs.addInstrumentToSongs.mockReturnValue(new Promise(() => {}));
    renderSongs();
    await selectSong('Alpha');

    await setInstrument('Bass');

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(mockedSongs.addInstrumentToSongs).toHaveBeenCalledTimes(1);
  });
});

describe('#71 review: Set instrument panel', () => {
  test('while the request runs, Cancel, ✕ and the instrument list are disabled', async () => {
    mockedSongs.addInstrumentToSongs.mockReturnValue(new Promise(() => {}));
    renderSongs();
    await selectSong('Alpha');

    await setInstrument('Bass');

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toBeDisabled();
  });

  // #360: Add to playlist is a modal window — nothing else on the page can be used while it is
  // open; opening it closes Set instrument.
  test('opening Add to playlist closes the Set instrument panel', async () => {
    renderSongs();
    await selectSong('Alpha');

    fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to playlist' }));
    expect(screen.queryByRole('combobox', { name: 'Instrument to add' })).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Add 1 song to playlists' })).toBeInTheDocument();
  });

  test('songs gone meanwhile (deleted in another tab) get their own message', async () => {
    mockedSongs.addInstrumentToSongs.mockRejectedValue(new SongsGoneError());
    renderSongs();
    await selectSong('Alpha');

    await setInstrument('Bass');

    expect(await screen.findByText("Couldn't set the instrument: some selected songs no longer exist. Reload the songlist.")).toBeInTheDocument();
  });

  test('when every selected song already had it, the message says so', async () => {
    mockedSongs.addInstrumentToSongs.mockResolvedValue({
      added: 0,
      alreadyHad: 2,
      songs: [{ ...alpha, instrument: ['Bass'] }, { ...beta, instrument: ['Bass'] }],
    } as never);
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');

    await setInstrument('Bass');

    expect(await screen.findByText('Every selected song already had Bass.')).toBeInTheDocument();
  });
});

describe('#98: Songlist labels once filters are used', () => {
  test('no "Mark as played" button under No instrument', async () => {
    renderSongs();
    await filterOnNoInstrument();
    await selectSong('Alpha');

    expect(screen.queryByRole('button', { name: /Mark as played/ })).not.toBeInTheDocument();
  });

  test('"Mark as played on Guitar" stays under a real instrument', async () => {
    mockedSongs.getAllSongs.mockResolvedValue([{ ...alpha, instrument: ['Guitar'] }, beta] as never);
    renderSongs();
    await filterOnInstrument('Guitar');
    await selectSong('Alpha');

    expect(screen.getByRole('button', { name: 'Mark as played on Guitar' })).toBeInTheDocument();
  });

  test('filters leaving no song say so, and Clear filters brings the songs back', async () => {
    renderSongs();
    await screen.findByText('Alpha');
    await filterOnInstrument('Guitar');

    expect(await screen.findByText('No songs match your filters.')).toBeInTheDocument();
    expect(screen.queryByText('No songs saved.')).not.toBeInTheDocument();

    // The sidebar has its own per-section Clear filters: use the one under the message.
    const empty = screen.getByText('No songs match your filters.').closest('div')!;
    fireEvent.click(within(empty).getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
  });

  test('with no song at all, the empty songlist screen shows, not a filters message', async () => {
    mockedSongs.getAllSongs.mockResolvedValue([] as never);
    renderSongs();

    expect(await screen.findByText('Your songlist is empty')).toBeInTheDocument();
    expect(screen.queryByText('No songs match your filters.')).not.toBeInTheDocument();
  });

  test('a search alone giving nothing still says so', async () => {
    renderSongs();
    await screen.findByText('Alpha');

    search('zzz');

    expect(await screen.findByText('No songs match your search.')).toBeInTheDocument();
  });

  test('a search and filters giving nothing point to the filters; Clear filters keeps the search', async () => {
    renderSongs();
    await screen.findByText('Alpha');
    search('alpha');
    await filterOnInstrument('Guitar');

    const empty = (await screen.findByText('No songs match your filters.')).closest('div')!;
    fireEvent.click(within(empty).getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByText('Alpha')).toBeInTheDocument();
    expect(screen.queryByText('Beta')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search by artist, title, or album…')).toHaveValue('alpha');
  });
});

describe('#132: a click on a mixed select-all clears the selection', () => {
  test('one song checked: the header is mixed, and a click leaves no song checked', async () => {
    renderSongs();
    await selectSong('Alpha');

    const selectAll = screen.getByRole('checkbox', { name: 'Select all' });
    expect(selectAll).toBePartiallyChecked();

    fireEvent.click(selectAll);

    expect(screen.getByRole('checkbox', { name: /Alpha/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Beta/ })).not.toBeChecked();
    expect(selectAll).not.toBeChecked();
    expect(selectAll).not.toBePartiallyChecked();
  });
});

describe('#134: the Set instrument menu closes like its ✕ on an outside click and on Escape', () => {
  const openSetInstrument = async () => {
    renderSongs();
    await selectSong('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));
    return screen.getByRole('combobox', { name: 'Instrument to add' });
  };
  const menuOpen = () => screen.queryByRole('combobox', { name: 'Instrument to add' }) !== null;

  test('an outside click closes it', async () => {
    await openSetInstrument();
    await pressOutside(screen.getByText('Beta'));
    expect(menuOpen()).toBe(false);
  });

  test('a click inside (choosing an instrument) leaves it open', async () => {
    const select = await openSetInstrument();
    fireEvent.mouseDown(select);
    expect(menuOpen()).toBe(true);
    // The list opens in a layer of its own, outside the panel: a press on an option is still
    // inside the panel.
    fireEvent.keyDown(select, { key: 'Enter' });
    const bass = await screen.findByRole('option', { name: 'Bass' });
    fireEvent.mouseDown(bass);
    fireEvent.click(bass);
    expect(menuOpen()).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toHaveTextContent('Bass');
  });

  test('Escape closes it and puts focus back on the Set instrument button', async () => {
    await openSetInstrument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(menuOpen()).toBe(false);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Set instrument' })).toHaveFocus());
  });

  test('closing drops the unconfirmed choice, as ✕ does', async () => {
    const select = await openSetInstrument();
    await chooseOption(select, 'Bass');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toHaveTextContent('Choose an instrument');
  });

  test('while the request runs, an outside click and Escape leave it open', async () => {
    mockedSongs.addInstrumentToSongs.mockReturnValue(new Promise(() => {}));
    renderSongs();
    await selectSong('Alpha');
    await setInstrument('Bass');

    fireEvent.mouseDown(screen.getByText('Beta'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(menuOpen()).toBe(true);
  });

  test('the button says whether its menu is open', async () => {
    renderSongs();
    await selectSong('Alpha');
    const button = screen.getByRole('button', { name: 'Set instrument' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });
});

test('#38: pressing Add to playlist with Set instrument open closes it, and the click opens the window', async () => {
  renderSongs();
  await selectSong('Alpha');
  fireEvent.click(screen.getByRole('button', { name: 'Set instrument' }));

  const addToPlaylist = screen.getByRole('button', { name: 'Add to playlist' });
  fireEvent.mouseDown(addToPlaylist); // a real click starts with a press outside Set instrument
  fireEvent.click(addToPlaylist);
  expect(screen.queryByRole('combobox', { name: 'Instrument to add' })).not.toBeInTheDocument();
  expect(await screen.findByRole('dialog', { name: 'Add 1 song to playlists' })).toBeInTheDocument();
});

describe('#149: the bulk panels are disclosures', () => {
  const pointsToItsPanel = (button: HTMLElement) => {
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const id = button.getAttribute('aria-controls');
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)).toBeInTheDocument();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('menuitem')).toBeNull();
  };

  test('Set instrument points to its open panel', async () => {
    renderSongs();
    await selectSong('Alpha');
    const button = screen.getByRole('button', { name: 'Set instrument' });
    fireEvent.click(button);
    pointsToItsPanel(button);
    expect(document.getElementById(button.getAttribute('aria-controls')!)).toContainElement(
      screen.getByRole('combobox', { name: 'Instrument to add' }));
  });

  // #360: Add to playlist opens a window instead (a button that says so, aria-haspopup).
  test('Add to playlist opens its window, holding the filter', async () => {
    renderSongs();
    await selectSong('Alpha');
    const button = screen.getByRole('button', { name: 'Add to playlist' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(button);
    const window = await screen.findByRole('dialog', { name: 'Add 1 song to playlists' });
    expect(within(window).getByRole('textbox', { name: 'Filter or create a playlist' })).toBeInTheDocument();
  });
});

// #350: "Mark as played on …" keeps the selection; the other bulk actions still clear it, for
// their own reasons (Set instrument: see #71 above, a song may leave the filtered view).
describe('#350: Delete selected still clears the selection', () => {
  test('the deleted songs are gone, and nothing stays selected', async () => {
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');

    await bulkAction('Delete selected');
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockedSongs.deleteSong).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/songs? selected/)).not.toBeInTheDocument());
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
  });
});

// #352: the window is in the top layer — an error written to the page behind it was invisible.
describe('#352: a failed Delete selected shows its error in the window', () => {
  beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); });

  test('nothing deleted: the window stays open with its error, the songs stay listed and selected', async () => {
    mockedSongs.deleteSong.mockRejectedValue(new Error('500'));
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');

    await bulkAction('Delete selected');
    const dialog = await screen.findByRole('dialog', { name: 'Delete 2 songs' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete every song. The ones left are still selected.");
    expect(screen.getByRole('dialog', { name: 'Delete 2 songs' })).toBeInTheDocument();
    expect(screen.getByText('2 songs selected')).toBeInTheDocument();
  });

  test('half way: the deleted song leaves, the other stays selected, and a retry deletes only it', async () => {
    mockedSongs.deleteSong.mockImplementation(async uid => { if (uid === 'song-b') throw new Error('500'); });
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');

    await bulkAction('Delete selected');
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    // The window now counts the one left, and says what failed.
    const dialog = await screen.findByRole('dialog', { name: 'Delete 1 song' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent("Couldn't delete every song.");
    expect(screen.queryByRole('checkbox', { name: /Alpha/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Beta/ })).toBeChecked();

    mockedSongs.deleteSong.mockClear();
    mockedSongs.deleteSong.mockResolvedValue(undefined);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mockedSongs.deleteSong).toHaveBeenCalledTimes(1);
    expect(mockedSongs.deleteSong).toHaveBeenCalledWith('song-b');
  });
});

// #353: the delete dialog says how many songs will go, in proper English.
describe('#353: the selection\'s delete dialog counts the songs', () => {
  test('two songs: "Delete 2 songs"', async () => {
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');
    expect(screen.getByText('2 songs selected')).toBeInTheDocument();

    await bulkAction('Delete selected');
    const dialog = await screen.findByRole('dialog', { name: 'Delete 2 songs' });
    expect(within(dialog).getByText('Are you sure you want to delete 2 songs?')).toBeInTheDocument();
  });

  test('one song: "Delete 1 song"', async () => {
    renderSongs();
    await selectSong('Alpha');

    await bulkAction('Delete selected');
    const dialog = await screen.findByRole('dialog', { name: 'Delete 1 song' });
    expect(within(dialog).getByText('Are you sure you want to delete 1 song?')).toBeInTheDocument();
  });
});

// #351: an action's request keeps the table on screen (it used to flash into the "Loading…"
// skeleton on every bulk action, and the selection bar under it jumped).
describe('#351: a bulk action keeps the list on screen', () => {
  test('while the delete runs, the songs stay listed and no skeleton shows', async () => {
    let finish: () => void = () => {};
    mockedSongs.deleteSong.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    renderSongs();
    await selectSong('Alpha');

    await bulkAction('Delete selected');
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockedSongs.deleteSong).toHaveBeenCalled());
    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading…' })).toBeNull();
    expect(screen.queryByText('Loading…')).toBeNull();
    finish();
    await waitFor(() => expect(screen.queryByText('Alpha')).not.toBeInTheDocument());
  });
});

// #361: the bar's ✕ Clear selection unticks every row.
describe('#361: Clear selection', () => {
  test('the rows are unticked and the bar goes', async () => {
    renderSongs();
    await selectSong('Alpha');
    await selectSong('Beta');
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.queryByText(/songs? selected/)).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Alpha/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Beta/ })).not.toBeChecked();
  });
});

// #362: with little room, Set instrument leaves for the Actions menu, and its item opens the
// real panel. jsdom lays nothing out: the bar's area is given 250 px, a button 100 px.
describe('#362: an action moved into the Actions menu', () => {
  const realRect = HTMLElement.prototype.getBoundingClientRect;
  beforeEach(() => {
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      const width = this.classList.contains('flex-1') ? 250 : this.tagName === 'BUTTON' ? 100 : 0;
      return { width, height: 0 } as DOMRect;
    };
  });
  afterEach(() => { HTMLElement.prototype.getBoundingClientRect = realRect; });

  test('Set instrument from the menu opens its panel', async () => {
    renderSongs();
    await selectSong('Alpha');
    // Add to playlist 100 + Actions 100 fit in 250, not Set instrument too
    expect(screen.getByRole('button', { name: 'Add to playlist' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Set instrument' })).toBeNull();

    await bulkAction('Set instrument');
    expect(await screen.findByText('Add an instrument')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toBeInTheDocument();
  });

  // #360: Add to playlist from the menu opens the same window as its button.
  test('Add to playlist from the menu opens its window', async () => {
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      const width = this.classList.contains('flex-1') ? 150 : this.tagName === 'BUTTON' ? 100 : 0;
      return { width, height: 0 } as DOMRect;
    };
    renderSongs();
    await selectSong('Alpha');
    // Only Actions fits in 150
    expect(screen.queryByRole('button', { name: 'Add to playlist' })).toBeNull();

    await bulkAction('Add to playlist');
    const window = await screen.findByRole('dialog', { name: 'Add 1 song to playlists' });
    expect(within(window).getByRole('textbox', { name: 'Filter or create a playlist' })).toHaveFocus();
  });
});

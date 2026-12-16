import { screen, fireEvent, within, act } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';
import { chooseOption } from '../test/chooseOption';

// #185 / #198: the user adds and removes Songlist sidebar sections; the layout is saved on the account.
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
    markPlayed: jest.fn().mockResolvedValue({}),
    getLastPlayForInstrument: jest.fn(),
  },
}));
jest.mock('../services/playlistService', () => ({
  playlistService: { getAllPlaylists: jest.fn().mockResolvedValue([]), addSongToPlaylist: jest.fn() },
}));
jest.mock('../services/profileService', () => ({
  profileService: { getProfile: jest.fn(), saveSonglistFilterSections: jest.fn() },
}));

import { songService } from '../services/songService';
import { profileService } from '../services/profileService';

const mockedSongs = songService as jest.Mocked<typeof songService>;
const profile = profileService as jest.Mocked<typeof profileService>;

const rock = { uid: 'song-a', title: 'Alpha', artist: 'A', genre: ['Rock'], instrument: null };
const jazz = { uid: 'song-b', title: 'Beta', artist: 'B', genre: ['Jazz'], instrument: null };

const accountLayout = (sections: string[] | null) =>
  profile.getProfile.mockResolvedValue({ songlistFilterSections: sections } as never);
const sidebar = () => document.getElementById('songs-sidebar')!;
// The shown sections, in sidebar order (a section waiting for an instrument renders nothing).
const shownSections = () =>
  Array.from(sidebar().querySelectorAll<HTMLElement>('[data-filter-section]')).map(el => el.dataset.filterSection);
// The default before #290: the four common sections and the four instrument-dependent ones.
const WITH_WAITING = ['instrument', 'playlist', 'difficulty', 'capo', 'tuning', 'technique', 'genre', 'language'];
const settle = () => act(() => new Promise(r => setTimeout(r, 0)));
// #342: the hidden filters, as chips under "Hidden filters" in the edit mode.
const hiddenFilters = () => screen.getByRole('group', { name: 'Hidden filters' });
// #341: the layout controls only show in the "Customize filters" edit mode.
const customize = () => fireEvent.click(screen.getByRole('button', { name: 'Customize filters' }));
const done = () => fireEvent.click(screen.getByRole('button', { name: 'Done' }));

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  mockedSongs.getAllSongs.mockResolvedValue([rock, jazz] as never);
  profile.saveSonglistFilterSections.mockResolvedValue(undefined as never);
  accountLayout(null);
});

test('never customised: the default is Instrument, Playlist, Genre, Language', async () => {
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(shownSections()).toEqual(['instrument', 'playlist', 'genre', 'language']);
});

// #341: a light sidebar at rest, the layout controls in an edit mode.
test('at rest: no handle, no ✕, no "+ Add filter"; "Customize filters" is there', async () => {
  accountLayout(['genre', 'key']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(screen.getByRole('button', { name: 'Genre' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Remove (Genre|Key)$/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '+ Add filter' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Customize filters' })).toBeInTheDocument();
});

test('edit mode: every module folds to its title with its handle and ✕; "Done" ends the Filters row', async () => {
  accountLayout(['genre', 'key']);
  localStorage.setItem('songsGenreAccordionOpen', 'true');
  localStorage.setItem('songsKeyFilter', 'C');
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Key: C' });
  await settle();
  expect(screen.getByRole('checkbox', { name: 'Rock' })).toBeInTheDocument(); // Genre open at rest
  // #290: the one "Clear all" is the active-filter row's, under the search.
  expect(within(sidebar()).queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();

  customize();
  for (const name of ['Genre', 'Key']) {
    expect(screen.getByRole('button', { name: `Move ${name}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Remove ${name}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument(); // no toggle, no › arrow
    expect(within(sidebar()).getByText(name)).toBeInTheDocument();
  }
  expect(screen.queryByRole('checkbox', { name: 'Rock' })).not.toBeInTheDocument(); // folded
  expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
  expect(within(sidebar()).queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Customize filters' })).not.toBeInTheDocument();
});

test('"Done" and Escape leave the edit mode; each module is back open or closed as it was', async () => {
  accountLayout(['genre', 'key']);
  localStorage.setItem('songsGenreAccordionOpen', 'true');
  localStorage.setItem('songsKeyAccordionOpen', 'false');
  renderSongs();
  await screen.findByText('Alpha');
  await settle();

  customize();
  done();
  expect(screen.getByRole('button', { name: 'Genre' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('button', { name: 'Key' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('checkbox', { name: 'Rock' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move Genre' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Customize filters' })).toHaveFocus();

  customize();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Genre' })).toHaveAttribute('aria-expanded', 'true');
});

test('each section has its ⋮⋮ handle on the left of its name, its ✕ on the right', async () => {
  accountLayout(['genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  const handle = screen.getByRole('button', { name: 'Move Genre' });
  const name = within(sidebar()).getByText('Genre');
  const remove = screen.getByRole('button', { name: 'Remove Genre' });
  expect(handle.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(name.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('the layout saved on the account is shown, in its order', async () => {
  accountLayout(['key', 'genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(shownSections()).toEqual(['key', 'genre']);
});

test('a hidden section whose filter is active is shown anyway', async () => {
  accountLayout(['genre']);
  localStorage.setItem('songsKeyFilter', 'C');
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Key: C' });
  await settle();
  expect(shownSections()).toEqual(['genre', 'key']);
});

test('✕ removes a section, clears its active filter, and saves the layout', async () => {
  accountLayout(WITH_WAITING);
  localStorage.setItem('songsGenreFilters', JSON.stringify(['Rock']));
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Rock' });
  await settle();
  customize();

  fireEvent.click(screen.getByRole('button', { name: 'Remove Genre' }));
  await settle();
  // The waiting sections stay listed in the edit mode (#343).
  expect(shownSections()).toEqual(['instrument', 'playlist', 'difficulty', 'capo', 'tuning', 'technique', 'language']);
  expect(screen.queryByRole('button', { name: 'Remove Rock' })).not.toBeInTheDocument();
  expect(screen.getByText('Beta')).toBeInTheDocument();
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith([
    'instrument', 'playlist', 'difficulty', 'capo', 'tuning', 'technique', 'language',
  ]);
});

test('edit mode lists every hidden filter as a chip; a chip adds its section at the end and saves', async () => {
  accountLayout(['genre']);
  localStorage.setItem('songsKeyAccordionOpen', 'false');
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(screen.queryByRole('group', { name: 'Hidden filters' })).not.toBeInTheDocument(); // at rest
  customize();

  expect(screen.getByRole('heading', { name: 'Hidden filters' })).toBeInTheDocument();
  // Each chip reads "+ Name" on screen and "Add Name" to a screen reader.
  const chips = within(hiddenFilters()).getAllByRole('button');
  expect(chips.map(b => b.textContent)).toEqual([
    'Instrument', 'Playlist', 'Difficulty', 'Capo', 'Tuning', 'Technique',
    'Language', 'Key', 'Mode', 'Time signature', 'BPM', 'Pitch',
  ].map(name => `＋Add ${name}`));
  expect(within(hiddenFilters()).getByRole('button', { name: 'Add Key' })).toHaveTextContent(/^＋/);
  expect(screen.queryByRole('button', { name: '+ Add filter' })).not.toBeInTheDocument();

  fireEvent.click(within(hiddenFilters()).getByRole('button', { name: 'Add Key' }));
  await settle();
  expect(shownSections()).toEqual(['genre', 'key']);
  expect(within(hiddenFilters()).queryByRole('button', { name: 'Add Key' })).not.toBeInTheDocument();
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(['genre', 'key']);
  done();
  // The spec: a chip no longer opens the section; it keeps its own open/closed state.
  expect(screen.getByRole('button', { name: 'Key' })).toHaveAttribute('aria-expanded', 'false');
});

test('"Reset to default", under the chips, brings the default back, keeping a section whose filter is active', async () => {
  accountLayout(['mode']);
  localStorage.setItem('songsKeyFilter', 'C');
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Key: C' });
  await settle();
  customize();

  const reset = screen.getByRole('button', { name: 'Reset to default' });
  expect(hiddenFilters().compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(reset);
  await settle();
  expect(shownSections()).toEqual(['instrument', 'playlist', 'genre', 'language', 'key']);
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(null);
});

test('with every filter shown, no "Hidden filters" block', async () => {
  accountLayout([
    'instrument', 'playlist', 'difficulty', 'capo', 'tuning', 'technique', 'genre',
    'language', 'key', 'mode', 'timeSignature', 'bpm', 'pitch',
  ]);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  expect(screen.queryByRole('heading', { name: 'Hidden filters' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reset to default' })).toBeInTheDocument();
});

test('removing every section leaves every filter as a chip', async () => {
  accountLayout(['genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();

  fireEvent.click(screen.getByRole('button', { name: 'Remove Genre' }));
  await settle();
  expect(shownSections()).toEqual([]);
  expect(within(hiddenFilters()).getAllByRole('button')).toHaveLength(13);
});

test('a failed save says so and Retry sends the layout again', async () => {
  accountLayout(['genre', 'key']);
  profile.saveSonglistFilterSections.mockRejectedValueOnce(new Error('offline'));
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();

  fireEvent.click(screen.getByRole('button', { name: 'Remove Key' }));
  expect(await screen.findByText("Couldn't save your filter layout")).toBeInTheDocument();
  expect(shownSections()).toEqual(['genre']); // the screen keeps what the user did

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await settle();
  expect(screen.queryByText("Couldn't save your filter layout")).not.toBeInTheDocument();
  expect(profile.saveSonglistFilterSections).toHaveBeenCalledTimes(2);
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(['genre']);
});

test('the last known layout is shown before the account answers (no flash of the default)', async () => {
  localStorage.setItem('songsFilterSections', JSON.stringify(['bpm']));
  profile.getProfile.mockReturnValue(new Promise(() => {}) as never); // never answers
  renderSongs();
  await screen.findByText('Alpha');
  expect(shownSections()).toEqual(['bpm']);
});

// jsdom lays nothing out (every box is 0×0), and dnd-kit's keyboard sensor moves by
// geometry: give each section a 60px-high box stacked in DOM order. Restore after use.
const stackSectionBoxes = () =>
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const section = this.closest('[data-filter-section]');
    const all = Array.from(sidebar().querySelectorAll('[data-filter-section]'));
    const top = section ? all.indexOf(section) * 60 : 0;
    const height = section ? 60 : 0;
    return { x: 0, y: top, top, left: 0, right: 300, bottom: top + height, width: 300, height, toJSON: () => ({}) } as DOMRect;
  });
const press = async (el: HTMLElement, key: string, code = key) => {
  fireEvent.keyDown(el, { key, code });
  await settle();
};

// #199: reorder from the keyboard (dnd-kit's keyboard sensor: Space, arrows, Space).
test('a section moves down from the keyboard with its handle, and the order is saved', async () => {
  accountLayout(['genre', 'key', 'mode']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();

  const rect = stackSectionBoxes();
  const handle = screen.getByRole('button', { name: 'Move Genre' });
  handle.focus();
  fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
  await settle();
  fireEvent.keyDown(handle, { key: 'ArrowDown', code: 'ArrowDown' });
  await settle();
  fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
  await settle();

  expect(shownSections()).toEqual(['key', 'genre', 'mode']);
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(['key', 'genre', 'mode']);
  rect.mockRestore();
});

test('Escape cancels a keyboard move: nothing changes, nothing is saved, the edit mode stays', async () => {
  accountLayout(['genre', 'key', 'mode']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  const rect = stackSectionBoxes();
  try {
    const handle = screen.getByRole('button', { name: 'Move Genre' });
    handle.focus();
    await press(handle, ' ', 'Space');
    await press(handle, 'ArrowDown');
    await press(handle, 'Escape');
    expect(shownSections()).toEqual(['genre', 'key', 'mode']);
    expect(profile.saveSonglistFilterSections).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument(); // #341: still customizing
    await press(handle, 'Escape');
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument(); // a second Escape leaves
  } finally {
    rect.mockRestore();
  }
});

test('keyboard moves are announced by section title', async () => {
  accountLayout(['genre', 'key', 'mode']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  const rect = stackSectionBoxes();
  try {
    const handle = screen.getByRole('button', { name: 'Move Genre' });
    handle.focus();
    await press(handle, ' ', 'Space');
    expect(await screen.findByText('Picked up Genre, position 1 of 3.')).toBeInTheDocument();
    await press(handle, 'ArrowDown');
    expect(await screen.findByText('Genre moved to position 2 of 3.')).toBeInTheDocument();
    await press(handle, ' ', 'Space');
  } finally {
    rect.mockRestore();
  }
});

// #185 review fixes.
test('quick changes are saved one after the other, the last layout last (never out of order)', async () => {
  accountLayout(['genre', 'key', 'mode']);
  let finishFirst!: () => void;
  profile.saveSonglistFilterSections
    .mockImplementationOnce(() => new Promise<void>(resolve => { finishFirst = resolve; }) as never)
    .mockResolvedValue(undefined as never);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();

  fireEvent.click(screen.getByRole('button', { name: 'Remove Key' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove Mode' }));
  await settle();
  expect(profile.saveSonglistFilterSections).toHaveBeenCalledTimes(1); // the second waits

  await act(async () => { finishFirst(); });
  await settle();
  expect(profile.saveSonglistFilterSections).toHaveBeenCalledTimes(2);
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(['genre']);
});

test('a section shown only because its filter is active is not saved into the layout', async () => {
  accountLayout(['genre', 'mode']);
  localStorage.setItem('songsKeyFilter', 'C');
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Key: C' });
  await settle();
  customize();
  expect(shownSections()).toEqual(['genre', 'mode', 'key']);

  fireEvent.click(screen.getByRole('button', { name: 'Remove Mode' }));
  await settle();
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(['genre']);
});

test('the layout from the account wins over the browser copy', async () => {
  localStorage.setItem('songsFilterSections', JSON.stringify(['bpm']));
  accountLayout(['key']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(shownSections()).toEqual(['key']);
  expect(localStorage.getItem('songsFilterSections')).toBe(JSON.stringify(['key']));
});

test('Instrument can move too, and the drop is announced', async () => {
  accountLayout(['instrument', 'genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  const rect = stackSectionBoxes();
  try {
    const handle = screen.getByRole('button', { name: 'Move Instrument' });
    handle.focus();
    await press(handle, ' ', 'Space');
    await press(handle, 'ArrowDown');
    await press(handle, ' ', 'Space');
    expect(await screen.findByText('Instrument dropped at position 2 of 2.')).toBeInTheDocument();
    expect(shownSections()).toEqual(['genre', 'instrument']);
    expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith(['genre', 'instrument']);
  } finally {
    rect.mockRestore();
  }
});

test('announced positions count the sections on screen, waiting ones included', async () => {
  accountLayout(WITH_WAITING); // no instrument: Difficulty, Capo, Tuning and Technique wait
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  const rect = stackSectionBoxes();
  try {
    const handle = screen.getByRole('button', { name: 'Move Genre' });
    handle.focus();
    await press(handle, ' ', 'Space');
    // In the edit mode the four waiting sections are on screen too (#343).
    expect(await screen.findByText('Picked up Genre, position 7 of 8.')).toBeInTheDocument();
    await press(handle, 'Escape');
  } finally {
    rect.mockRestore();
  }
});

// #343: the sections waiting for an instrument are listed in the edit mode, with their reason.
const section = (id: string) => sidebar().querySelector<HTMLElement>(`[data-filter-section="${id}"]`)!;

test('with no instrument, the edit mode lists the waiting sections with their reason', async () => {
  accountLayout(WITH_WAITING);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(shownSections()).toEqual(['instrument', 'playlist', 'genre', 'language']); // at rest, as today

  customize();
  expect(shownSections()).toEqual(['instrument', 'playlist', 'difficulty', 'capo', 'tuning', 'technique', 'genre', 'language']);
  expect(section('difficulty')).toHaveTextContent('needs a song instrument');
  expect(section('capo')).toHaveTextContent('needs Guitar as the song instrument');
  expect(section('tuning')).toHaveTextContent('needs a song instrument');
  expect(section('technique')).toHaveTextContent('needs a song instrument');
  expect(section('genre')).not.toHaveTextContent('needs');
  expect(screen.getByRole('button', { name: 'Move Capo' })).toBeInTheDocument();

  done();
  expect(shownSections()).toEqual(['instrument', 'playlist', 'genre', 'language']);
});

test('a waiting section can be removed like any other; the saved layout keeps the others in place', async () => {
  accountLayout(WITH_WAITING);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Capo' }));
  await settle();
  expect(profile.saveSonglistFilterSections).toHaveBeenLastCalledWith([
    'instrument', 'playlist', 'difficulty', 'tuning', 'technique', 'genre', 'language',
  ]);
  expect(within(hiddenFilters()).getByRole('button', { name: 'Add Capo' })).toBeInTheDocument();
});

test('the reason follows the instrument: Piano, Capo needs Guitar; Drums, Tuning needs an instrument with tunings', async () => {
  accountLayout(['instrument', 'difficulty', 'capo', 'tuning']);
  localStorage.setItem('songsInstrumentFilter', 'Piano');
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Piano' });
  await settle();

  customize();
  expect(section('capo')).toHaveTextContent('needs Guitar as the song instrument');
  expect(section('difficulty')).not.toHaveTextContent('needs');
  done();

  await chooseOption(screen.getByRole('combobox', { name: "Song's instrument" }), 'Drums');
  await settle();
  customize();
  expect(section('tuning')).toHaveTextContent('needs an instrument with tunings');
});

// Code review of #290.
test('Escape outside the sidebar does not leave the edit mode (the song search keeps its Escape)', async () => {
  accountLayout(['genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  const search = screen.getByPlaceholderText('Search by artist, title, or album…');
  search.focus();
  fireEvent.keyDown(search, { key: 'Escape' });
  expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  expect(search).toHaveFocus();
});

test('collapsing the sidebar leaves the edit mode', async () => {
  accountLayout(['genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
  expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Customize filters' })).toBeInTheDocument();
});

test('after a chip or a ✕, the focus goes to the next one, then the previous one, then "Done"', async () => {
  accountLayout([
    'instrument', 'playlist', 'difficulty', 'capo', 'tuning', 'technique', 'genre',
    'language', 'key', 'mode', 'timeSignature', 'bpm',
  ]); // only Pitch is hidden
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  customize();

  fireEvent.click(screen.getByRole('button', { name: 'Remove Key' }));
  await settle();
  expect(screen.getByRole('button', { name: 'Remove Mode' })).toHaveFocus(); // the next module
  fireEvent.click(screen.getByRole('button', { name: 'Remove BPM' }));
  await settle();
  expect(screen.getByRole('button', { name: 'Remove Time signature' })).toHaveFocus(); // the last: the previous

  // The chips: Key, BPM, Pitch (the filters' own order).
  fireEvent.click(within(hiddenFilters()).getByRole('button', { name: 'Add Key' }));
  await settle();
  expect(within(hiddenFilters()).getByRole('button', { name: 'Add BPM' })).toHaveFocus(); // the next chip
  fireEvent.click(within(hiddenFilters()).getByRole('button', { name: 'Add Pitch' }));
  await settle();
  expect(within(hiddenFilters()).getByRole('button', { name: 'Add BPM' })).toHaveFocus(); // the last: the previous chip
  fireEvent.click(within(hiddenFilters()).getByRole('button', { name: 'Add BPM' }));
  await settle();
  expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus(); // no chip left
});

// #290, after the guided test: a one-line help in the edit mode, the mobile toggle in the card.
test('the edit mode says how to reorder and hide; at rest it says nothing', async () => {
  accountLayout(['genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  expect(within(sidebar()).queryByText('Drag ⋮⋮ to reorder, ✕ to hide.')).not.toBeInTheDocument();
  customize();
  expect(within(sidebar()).getByText('Drag ⋮⋮ to reorder, ✕ to hide.')).toBeInTheDocument();
});

test('on a phone, the "Filters" toggle heads the filters card; closing it leaves the edit mode', async () => {
  accountLayout(['genre']);
  renderSongs();
  await screen.findByText('Alpha');
  await settle();
  const toggle = within(sidebar()).getByRole('button', { name: 'Show filters' });
  fireEvent.click(toggle);
  customize();
  fireEvent.click(within(sidebar()).getByRole('button', { name: 'Hide filters' }));
  expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
});

test('never customised, with Guitar chosen: still the four defaults (Capo and the others are added by hand)', async () => {
  localStorage.setItem('songsInstrumentFilter', 'Guitar');
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Guitar' });
  await settle();
  expect(shownSections()).toEqual(['instrument', 'playlist', 'genre', 'language']);
  customize();
  expect(within(hiddenFilters()).getByRole('button', { name: 'Add Capo' })).toBeInTheDocument();
});

// #290: a module's "Clear" empties that module (it used to toggle an empty value in).
test('"Clear" under Genre removes every genre filter, and the songs come back', async () => {
  accountLayout(['genre']);
  localStorage.setItem('songsGenreAccordionOpen', 'true');
  localStorage.setItem('songsGenreFilters', JSON.stringify(['Rock']));
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Rock' });
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Clear Genre' }));
  await settle();
  expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
  expect(screen.getByText('Beta')).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('songsGenreFilters')!)).toEqual([]);
  expect(screen.queryByRole('button', { name: 'Clear Genre' })).not.toBeInTheDocument();
});

// The old "Clear filters" left an empty value in the browser copy: it must not come back as a
// blank chip.
test('an empty genre, technique or language saved by the old "Clear filters" is ignored', async () => {
  localStorage.setItem('songsGenreFilters', JSON.stringify(['Rock', '']));
  localStorage.setItem('songsLanguageFilters', JSON.stringify(['']));
  localStorage.setItem('songsTechniqueFilters', JSON.stringify(['']));
  renderSongs();
  await screen.findByRole('button', { name: 'Remove Rock' });
  await settle();
  const row = screen.getByRole('group', { name: 'Active filters' });
  const chips = within(row).getAllByRole('button').filter(b => b.getAttribute('aria-label')?.startsWith('Remove'));
  expect(chips.map(b => b.getAttribute('aria-label'))).toEqual(['Remove Rock']);
});

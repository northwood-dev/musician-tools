import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { act } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';
import { makeSong } from '../test/makeSong';

// Two songs sharing the artist 'A', so renaming Alpha's title to 'Beta' makes a
// live duplicate (title+artist match) — used for the freeze test.
jest.mock('../services/songService', () => ({
  // Spread the real module so the SongConflictError class stays available (the
  // source imports it for the 409 branch); only the service object is mocked.
  ...jest.requireActual('../services/songService'),
  songService: {
    getAllSongs: jest.fn().mockResolvedValue([
      { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] },
      { uid: 'song-b', title: 'Beta', artist: 'A', instrument: ['Guitar'] },
    ]),
    updateSong: jest.fn().mockResolvedValue({ uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] }),
    createSong: jest.fn().mockResolvedValue({}),
    deleteSong: jest.fn().mockResolvedValue(undefined),
    getSong: jest.fn(),
  },
}));
jest.mock('../services/instrumentService', () => ({ instrumentService: { getAll: jest.fn().mockResolvedValue([]) } }));
jest.mock('../services/songPlayService', () => ({
  songPlayService: { getPlays: jest.fn().mockResolvedValue([]), getLastPlays: jest.fn().mockResolvedValue({}), markPlayed: jest.fn().mockResolvedValue({}), getLastPlayForInstrument: jest.fn() },
}));
jest.mock('../services/playlistService', () => ({
  playlistService: { getAllPlaylists: jest.fn().mockResolvedValue([]), addSongToPlaylist: jest.fn(), removeSongFromPlaylist: jest.fn(), updatePlaylist: jest.fn() },
}));

import { songService, SongConflictError } from '../services/songService';
import { playlistService } from '../services/playlistService';
import { songPlayService } from '../services/songPlayService';
const updateSong = songService.updateSong as jest.Mock;
const createSong = songService.createSong as jest.Mock;
const deleteSong = songService.deleteSong as jest.Mock;
const getAllSongs = songService.getAllSongs as jest.Mock;
const getSong = songService.getSong as jest.Mock;

const DEFAULT_SONGS = [
  { uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] },
  { uid: 'song-b', title: 'Beta', artist: 'A', instrument: ['Guitar'] },
];

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  updateSong.mockResolvedValue({ uid: 'song-a', title: 'Alpha', artist: 'A', instrument: ['Guitar'] });
  // clearAllMocks wipes call data but not implementations — restore the default list so a
  // test that overrides getAllSongs (persistent mockResolvedValue) can't leak into the next.
  getAllSongs.mockResolvedValue(DEFAULT_SONGS);
  // getSong is per-test (deep-link cases); reset its impl so a persistent mock (needed
  // because StrictMode double-invokes the fetch) can't leak forward.
  getSong.mockReset();
  // story 21.2: CatalogSourceBanner fetches getSong on every fiche render → give a benign
  // default (renders nothing without sourceCatalog); deep-link tests override it below.
  getSong.mockResolvedValue({});
});

describe('Songs — auto-save (story 13.1)', () => {
  test('an edit auto-saves after a debounce and keeps you on the song', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'New Artist' } });

    await waitFor(
      () => expect(updateSong).toHaveBeenCalledWith('song-a', expect.objectContaining({ artist: 'New Artist' })),
      { timeout: 2500 },
    );
    // Still on the edit screen (not redirected to the list) + ambient "Saved" status.
    expect(screen.getByRole('button', { name: /back to songlist/i })).toBeInTheDocument();
    await screen.findByText(/saved/i);
  });

  test('Back to songlist flushes a pending edit, then returns to the list', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Quick' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i })); // before the debounce fires

    await waitFor(() => expect(updateSong).toHaveBeenCalledWith('song-a', expect.objectContaining({ artist: 'Quick' })));
    await waitFor(() => expect(screen.queryByRole('button', { name: /back to songlist/i })).not.toBeInTheDocument());
  });

  test('a duplicate title blocks the save entirely — nothing is persisted (17.2 hardens 13.1)', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Beta' } }); // Beta + A → live duplicate
    // The debounce fires, but the duplicate blocks the write: no update at all
    // (was "freeze identity but save the rest" in 13.1).
    await screen.findByText(/not saved — already exists/i, undefined, { timeout: 2500 });
    expect(updateSong).not.toHaveBeenCalled();
  });

  // #390: leaving says what happened to the changes — and only when something was lost.
  test('leaving with an emptied title shows the "no title" window and no error toast', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    await screen.findByText(/no title anymore/i);
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    expect(screen.queryByText("Couldn't save some changes.")).toBeNull();
  });

  test('leaving with a duplicate says the changes were not saved, and why', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Beta' } }); // Beta + A → live duplicate
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    expect(await screen.findByText(`Couldn't save your changes to "A — Beta": this song is already in your songlist.`)).toBeInTheDocument();
    expect(updateSong).not.toHaveBeenCalled();
  });

  // #390 review: a duplicate the server finds (409) on the leaving save says the same.
  test('leaving when the server refuses a duplicate (409) says why too', async () => {
    updateSong.mockRejectedValueOnce(new SongConflictError({ uid: 'song-x', title: 'Alpha', artist: 'Other', instrument: [] } as never));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Other' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    expect(await screen.findByText(`Couldn't save your changes to "Other — Alpha": this song is already in your songlist.`)).toBeInTheDocument();
  });

  test('leaving after a failed save names the song', async () => {
    updateSong.mockRejectedValue(new Error('network'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Boom' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    expect(await screen.findByText(`Couldn't save your changes to "Boom — Alpha".`)).toBeInTheDocument();
  });

  // #392: a save still running when the user leaves, that fails after — said on the list.
  test('a save still running when the user leaves, failing after, is said on the list', async () => {
    let fail: (e: Error) => void = () => {};
    updateSong.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    updateSong.mockRejectedValue(new Error('network'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Slow' } });
    await waitFor(() => expect(updateSong).toHaveBeenCalledTimes(1), { timeout: 2500 }); // the debounced save is running
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /back to songlist/i })).not.toBeInTheDocument());

    await act(async () => { fail(new Error('network')); });
    expect(await screen.findByText(`Couldn't save your changes to "Slow — Alpha".`)).toBeInTheDocument();
  });

  // #392: the browser's Back used to drop an edit not saved yet, without even trying.
  test('Back saves an edit not saved yet, and says so when that fails', async () => {
    updateSong.mockRejectedValue(new Error('network'));
    const { router } = renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Boom' } });
    await act(async () => { await router.navigate(-1); }); // before the debounce

    await waitFor(() => expect(updateSong).toHaveBeenCalledWith('song-a', expect.objectContaining({ artist: 'Boom' })));
    expect(await screen.findByText(`Couldn't save your changes to "Boom — Alpha".`)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/songs'));
  });

  test('Escape leaves like "← Songlist": a failed save is said', async () => {
    updateSong.mockRejectedValue(new Error('network'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Boom' } });
    fireEvent.keyDown(screen.getByLabelText('Artist'), { key: 'Escape' });

    expect(await screen.findByText(`Couldn't save your changes to "Boom — Alpha".`)).toBeInTheDocument();
    expect(updateSong).toHaveBeenCalledTimes(1); // one leave, one try
  });

  // #392 review: a save still running for A, failing once B is open, names A — not B — and
  // B's form doesn't show A's failure.
  test('a save still running when the user opens another song names the right song', async () => {
    let fail: (e: Error) => void = () => {};
    updateSong.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    const { router } = renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Slow' } });
    await waitFor(() => expect(updateSong).toHaveBeenCalledTimes(1), { timeout: 2500 }); // running
    await act(async () => { await router.navigate('/songs/song-b'); });
    await waitFor(() => expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Beta'));

    await act(async () => { fail(new Error('network')); });
    expect(await screen.findByText(`Couldn't save your changes to "Slow — Alpha".`)).toBeInTheDocument();
  });

  // #392 review: back on the list, the page kept the form's last state and saved it again as a
  // NEW song 1.2 s later (or, same title and artist, said "already in your songlist").
  test('back on the list after a failed save, nothing is created and the failure is said once', async () => {
    updateSong.mockRejectedValue(new Error('network'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'practice the bridge' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    expect(await screen.findByText(`Couldn't save your changes to "A — Alpha".`)).toBeInTheDocument();
    await act(async () => { await new Promise(r => setTimeout(r, 1600)); }); // past the debounce
    expect(createSong).not.toHaveBeenCalled();
    expect(screen.getByText(`Couldn't save your changes to "A — Alpha".`)).toBeInTheDocument();
  });

  test('a failed save surfaces the "Not saved" status', async () => {
    updateSong.mockRejectedValueOnce(new Error('network'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Boom' } });

    await waitFor(() => expect(screen.getByText(/not saved/i)).toBeInTheDocument(), { timeout: 2500 });
  });

  test('toggling a playlist in edit mode persists immediately (AC12)', async () => {
    (playlistService.getAllPlaylists as jest.Mock).mockResolvedValue([{ uid: 'pl-1', name: 'Rock', songUids: [] }]);
    (playlistService.addSongToPlaylist as jest.Mock).mockResolvedValue({});
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));

    const picker = await screen.findByPlaceholderText(/search, select or create a playlist/i);
    fireEvent.focus(picker);
    fireEvent.click(await screen.findByRole('option', { name: 'Rock' }));

    await waitFor(() => expect(playlistService.addSongToPlaylist).toHaveBeenCalledWith('pl-1', 'song-a'));
  });
});

describe('Songs — auto-create at debounce (story 17.2)', () => {
  const openAddForm = async () => {
    renderSongs();
    fireEvent.click(await screen.findByRole('button', { name: /add a song/i }));
  };

  test('typing a title auto-creates at the debounce and stays on the form (invisible add→edit)', async () => {
    createSong.mockResolvedValueOnce({ uid: 'new-1', title: 'Fresh Tune', artist: '', instrument: [] });
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fresh Tune' } });

    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    expect(createSong.mock.calls[0][0]).toEqual(expect.objectContaining({ title: 'Fresh Tune' }));
    // No redirect to the list — still on the form, now saved.
    expect(screen.getByRole('button', { name: /back to songlist/i })).toBeInTheDocument();
    await screen.findByText(/saved/i);
  });

  test('under StrictMode, auto-create still switches to edit — no self-duplicate on any title', async () => {
    // Regression (manual QA): StrictMode's mount→unmount→mount flipped isMountedRef to
    // false permanently, so the add→edit navigate was skipped, the form stayed in add
    // mode, and the just-created song matched ITSELF → "already exists" for every title.
    createSong.mockResolvedValueOnce({ uid: 'strict-1', title: 'Zzz Unique', artist: '', instrument: [] });
    renderSongs('/songs/new');
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Zzz Unique' } });
    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    await screen.findByText(/saved/i);
    // The created song must not be flagged as a duplicate of itself...
    expect(screen.queryByText(/already exists/i)).not.toBeInTheDocument();
    // ...and editing another field must UPDATE it, not fire a second CREATE.
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Band' } });
    await waitFor(() => expect(updateSong).toHaveBeenCalledWith('strict-1', expect.anything()), { timeout: 2500 });
    expect(createSong).toHaveBeenCalledTimes(1);
  });

  test('#211: a new song is created suggested to the Catalog; unchecking the box makes it private', async () => {
    createSong.mockResolvedValueOnce({ uid: 'new-s', title: 'Mine', artist: '', instrument: [], catalogSuggestion: 'private' });
    await openAddForm();
    const box = screen.getByRole('checkbox', { name: 'Suggest this song for the Catalog' });
    expect(box).toBeChecked();
    fireEvent.click(box);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Mine' } });
    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    expect(createSong.mock.calls[0][0]).toEqual(expect.objectContaining({ title: 'Mine', catalogSuggestion: 'private' }));
  });

  test('#211: left checked, the new song is created suggested', async () => {
    createSong.mockResolvedValueOnce({ uid: 'new-t', title: 'Cover', artist: '', instrument: [], catalogSuggestion: 'suggested' });
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cover' } });
    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    expect(createSong.mock.calls[0][0]).toEqual(expect.objectContaining({ catalogSuggestion: 'suggested' }));
  });

  test('an empty title never creates a song', async () => {
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '   ' } }); // whitespace only
    await new Promise(r => setTimeout(r, 1500)); // let a debounce elapse
    expect(createSong).not.toHaveBeenCalled();
  });

  test('a slow create is not double-fired by a second debounce (in-flight lock)', async () => {
    let resolveCreate!: (v: unknown) => void;
    createSong.mockImplementationOnce(() => new Promise(res => { resolveCreate = res; }));
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'InFlight' } });
    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    // Type more while the create is still in flight → a new debounce fires, but the
    // in-flight lock blocks a second create.
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'X' } });
    await new Promise(r => setTimeout(r, 1500));
    expect(createSong).toHaveBeenCalledTimes(1);
    resolveCreate({ uid: 'new-2', title: 'InFlight', artist: 'X', instrument: [] });
    await screen.findByText(/Saved ✓/);
  });

  test('leaving while a create is in flight keeps the song without stranding editing or a false toast (HIGH regression)', async () => {
    let resolveCreate!: (v: unknown) => void;
    createSong.mockImplementationOnce(() => new Promise(res => { resolveCreate = res; }));
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Slow' } });
    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    // Leave to the list WHILE the create is still in flight.
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));
    // Now the create resolves: the song is kept, but editing must NOT be re-armed on
    // the list (that stranded editingUid → the next nav silently deleted the song).
    resolveCreate({ uid: 'slow-1', title: 'Slow', artist: '', instrument: [] });
    await waitFor(() => expect(screen.queryByRole('button', { name: /back to songlist/i })).not.toBeInTheDocument());
    expect(screen.queryByText(/could not be saved/i)).not.toBeInTheDocument(); // no false failure toast
    expect(deleteSong).not.toHaveBeenCalled(); // the created song is kept, not silently removed
  });

  test('a failed create keeps the draft and shows "Not saved — retrying"', async () => {
    createSong.mockRejectedValueOnce(new Error('network'));
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Boom' } });
    await screen.findByText(/not saved — retrying/i, undefined, { timeout: 2500 });
  });

  test('a 409 on create blocks and surfaces "already exists" (no song persisted)', async () => {
    createSong.mockRejectedValueOnce(new SongConflictError({ uid: 'existing', title: 'Dup', artist: '', instrument: [] } as never));
    await openAddForm();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Dup' } });
    const hits = await screen.findAllByText(/already exists/i, undefined, { timeout: 2500 });
    expect(hits.length).toBeGreaterThan(0);
  });

  test('a 409 on update blocks the edit and surfaces "already exists"', async () => {
    updateSong.mockRejectedValueOnce(new SongConflictError({ uid: 'song-b', title: 'Beta', artist: 'A', instrument: [] } as never));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Unique Artist' } }); // no client-side dup
    const hits = await screen.findAllByText(/already exists/i, undefined, { timeout: 2500 });
    expect(hits.length).toBeGreaterThan(0);
  });
});

describe('Songs — empty-title Seuil 1 on leave (story 17.2)', () => {
  test('emptying the title of a fresh auto-created song deletes it silently on leave', async () => {
    createSong.mockResolvedValueOnce({ uid: 'new-3', title: 'Temp', artist: '', instrument: [] });
    const { router } = renderSongs();
    fireEvent.click(await screen.findByRole('button', { name: /add a song/i }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Temp' } });
    await waitFor(() => expect(createSong).toHaveBeenCalledTimes(1), { timeout: 2500 });
    // The page moves to the new song's URL in a transition (#174): wait for it, as a
    // user would see the song open before leaving it.
    await waitFor(() => expect(router.state.location.pathname).toBe('/songs/new-3'));
    expect(await screen.findByText(/Saved/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    await waitFor(() => expect(deleteSong).toHaveBeenCalledWith('new-3'));
    expect(screen.queryByText(/no title anymore/i)).not.toBeInTheDocument(); // silent, no popup
  });

  test('a server-loaded song with no content is still "fresh" — emptying its title deletes silently', async () => {
    // Regression (manual QA): a form rebuilt from a real server record carries
    // uid/userUid/timestamps and null (not '') for empty text; the old exact-JSON
    // freshness check tripped on those and wrongly popped the "no title" dialog.
    getAllSongs.mockResolvedValue([makeSong({ uid: 'draft-1', title: 'Draft' })]);
    renderSongs();
    fireEvent.click(await screen.findByText('Draft'));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));
    await waitFor(() => expect(deleteSong).toHaveBeenCalledWith('draft-1')); // silent delete
    expect(screen.queryByText(/no title anymore/i)).not.toBeInTheDocument(); // no popup
  });

  test('emptying the title of a song with value shows the popup (not silent)', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha')); // existing song → has value
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));

    await screen.findByText(/no title anymore/i);
    expect(deleteSong).not.toHaveBeenCalled();
  });

  test('confirming Delete in the popup removes the song and leaves', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));
    await screen.findByText(/no title anymore/i);

    // The popup's Delete (not the SongForm's Delete) — scope to the dialog.
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(deleteSong).toHaveBeenCalledWith('song-a'));
  });

  // #352: it used to close first and swallow the failure, leaving the user on the list with the
  // song still there and no word about it.
  test('a failed Delete in the "no title" popup shows its error there and stays on the song', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    deleteSong.mockRejectedValueOnce(new Error('500'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));
    await screen.findByText(/no title anymore/i);

    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the song.");
    expect(screen.getByText(/no title anymore/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toBeInTheDocument();
  });

  // #352: the window is in the top layer — the old page banner behind it could not be seen.
  test('a failed delete shows its error in the window, which stays open for a retry', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    deleteSong.mockRejectedValueOnce(new Error('500'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.click(await screen.findByRole('button', { name: /^delete$/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete song' });
    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the song.");
    expect(screen.getByRole('dialog', { name: 'Delete song' })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(deleteSong).toHaveBeenCalledTimes(2);
  });

  // Manual QA regression (StrictMode-only): deleting an empty-titled song via the trash
  // button navigated to the list, and that navigate re-tripped the empty-title useBlocker
  // → a SECOND "no title" popup stacked on top of the delete confirm. Only reproduces
  // under StrictMode's double-invoke, so this test must run strict.
  test('deleting an empty-titled song via the trash button does not stack a "no title" popup', async () => {
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha')); // edit song-a
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: '' } });
    // The form's own Delete button (no dialog open yet) → delete-confirm dialog.
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    await screen.findByText(/are you sure you want to delete this song/i);
    // #353: one song from its page: "Delete song", no count.
    expect(screen.getByRole('dialog', { name: 'Delete song' })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(deleteSong).toHaveBeenCalledWith('song-a'));
    // After a deliberate delete we must LAND ON THE LIST — the navigate must not be
    // re-tripped by the empty-title guard into a second "no title" popup on the form.
    await screen.findByRole('button', { name: /add a song/i });
    expect(screen.queryByText(/no title anymore/i)).not.toBeInTheDocument();
  });
});

describe('Songs — routes & deep-links (story 18.2)', () => {
  // Persistent (not ...Once) mocks: StrictMode double-invokes the build-form effect, so
  // getSong fires twice on a deep-link (the first fetch is cancelled). makeSong gives a
  // server-shaped record (nulls, timestamps) rather than a minimal inline object.
  test('deep-link to /songs/:uid opens the edit form (refresh keeps the song)', async () => {
    getSong.mockResolvedValue(makeSong({ uid: 'deep-1', title: 'Deep Cut', artist: 'Z', instrument: ['Guitar'] }));
    renderSongs('/songs/deep-1');
    // The form is shown (Back to songlist bar), loaded from getSong, not the list.
    expect(await screen.findByRole('button', { name: /back to songlist/i })).toBeInTheDocument();
    expect((await screen.findByLabelText('Title') as HTMLInputElement).value).toBe('Deep Cut');
    expect(getSong).toHaveBeenCalledWith('deep-1');
  });

  test('deep-link to an unknown/foreign song uid shows "Song not found" (scoped 404)', async () => {
    getSong.mockRejectedValue(new Error('not found'));
    renderSongs('/songs/ghost');
    expect(await screen.findByText(/song not found/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
  });

  test('the "Add a song" entry navigates to the add form', async () => {
    renderSongs();
    fireEvent.click(await screen.findByRole('button', { name: /add a song/i }));
    // Blank add form: Title empty, still on the form (Back bar present).
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: /back to songlist/i })).toBeInTheDocument();
  });

  // Code-review 18.2 (HIGH): an unbuilt or not-found form (empty title, editingUid from
  // the URL) must NOT be mistaken for a fresh titleless draft and silently deleted.
  test('leaving the "Song not found" screen does not delete the foreign/unknown song', async () => {
    getSong.mockRejectedValue(new Error('not found'));
    renderSongs('/songs/ghost');
    await screen.findByText(/song not found/i); // wait for the 404 screen (not the loading flash)
    fireEvent.click(screen.getByRole('button', { name: /back to songlist/i }));
    await waitFor(() => expect(screen.queryByText(/song not found/i)).not.toBeInTheDocument());
    expect(deleteSong).not.toHaveBeenCalled(); // no mutating request for a song that isn't yours
  });

  test('leaving a deep-link form while it is still loading does not delete the song', async () => {
    let resolveGet!: (v: unknown) => void;
    // Persistent impl (StrictMode calls getSong twice); the last-assigned resolver is the
    // live fetch's — resolving it stands in for the in-flight request completing.
    getSong.mockImplementation(() => new Promise(res => { resolveGet = res; }));
    renderSongs('/songs/real-1');
    // Form shell is up (Back bar) while getSong is still in flight, title empty.
    fireEvent.click(await screen.findByRole('button', { name: /back to songlist/i }));
    // The fetch resolves after we've left — must NOT trigger a delete of the real song.
    resolveGet(makeSong({ uid: 'real-1', title: 'Real' }));
    await waitFor(() => expect(deleteSong).not.toHaveBeenCalled());
  });
});

describe('Songs — errors are announced (#128)', () => {
  test('a failed load is announced as an alert (the loading-error region, #224)', async () => {
    getAllSongs.mockRejectedValue(new Error('network'));
    renderSongs();
    await screen.findByText("Couldn't load your songlist.");
    expect(screen.getByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load your songlist.");
  });

  test('"Not saved — retrying" is announced politely (role="status")', async () => {
    updateSong.mockRejectedValueOnce(new Error('network'));
    renderSongs();
    fireEvent.click(await screen.findByText('Alpha'));
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Boom' } });
    await waitFor(
      () => expect(screen.getAllByRole('status').some(el => /not saved/i.test(el.textContent ?? ''))).toBe(true),
      { timeout: 2500 },
    );
  });
});

// #224: a Songlist that didn't load says so where the list goes, with Retry — never as an empty
// Songlist (the "Browse the Catalog" welcome), and not in the banner, which is for failed saves.
// A reload never takes back a list already loaded (same rule as the page's playlists).
describe('Songs — a failed load (#224)', () => {
  const ZOMBIE = [{ uid: 's1', title: 'Zombie', artist: 'The Cranberries' }];

  test('says what did not load, with Retry — never the empty-Songlist welcome nor the banner', async () => {
    getAllSongs.mockRejectedValue(new Error('network'));
    renderSongs();
    expect(await screen.findByText("Couldn't load your songlist.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText('Your songlist is empty')).toBeNull();
    expect(screen.queryByText('Error while loading songs')).toBeNull();
  });

  // Found in the browser: a selection kept from an earlier visit offered "Delete selected" on
  // songs the page couldn't show.
  test('no bulk actions on songs that did not load (a selection kept from an earlier visit)', async () => {
    localStorage.setItem('songsSelectedUids', JSON.stringify(['s1']));
    getAllSongs.mockRejectedValue(new Error('network'));
    renderSongs();
    await screen.findByText("Couldn't load your songlist.");
    // #351: Delete selected sits in the bar's Actions menu; the bar itself must be gone.
    expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear selection' })).toBeNull();
    expect(screen.queryByText(/songs? selected/)).toBeNull();
  });

  test('Retry loads the songs and their plays', async () => {
    getAllSongs.mockRejectedValue(new Error('network'));
    renderSongs();
    const retry = await screen.findByRole('button', { name: 'Retry' });
    getAllSongs.mockResolvedValue(ZOMBIE);
    fireEvent.click(retry);
    expect(await screen.findByText('Zombie')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your songlist.")).toBeNull();
    await waitFor(() => expect(songPlayService.getLastPlays).toHaveBeenCalled()); // #244: one request for all
  });

  test('a failure that answers late never hides songs that arrived', async () => {
    let failLate!: (error: Error) => void;
    getAllSongs
      .mockImplementationOnce(() => new Promise((_, reject) => { failLate = reject; }))
      .mockResolvedValue(ZOMBIE);
    renderSongs();
    expect(await screen.findByText('Zombie')).toBeInTheDocument();
    await act(async () => { failLate(new Error('network')); });
    expect(screen.getByText('Zombie')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your songlist.")).toBeNull();
  });

  test('a list already loaded stays when the reload on coming back fails', async () => {
    getAllSongs.mockResolvedValue(ZOMBIE);
    getSong.mockResolvedValue({ ...ZOMBIE[0] });
    const { router } = renderSongs();
    expect(await screen.findByText('Zombie')).toBeInTheDocument();
    await act(async () => { await router.navigate('/songs/s1'); });
    await screen.findByDisplayValue('Zombie');
    getAllSongs.mockRejectedValue(new Error('network'));
    await act(async () => { await router.navigate('/songs'); });
    await waitFor(() => expect(getAllSongs.mock.results.at(-1)?.value).rejects.toThrow('network'));
    expect(await screen.findByText('Zombie')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your songlist.")).toBeNull();
  });
});

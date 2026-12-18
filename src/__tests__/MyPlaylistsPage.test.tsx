import { fireEvent, render, screen, within } from '@testing-library/react';
import MyPlaylistsPage from '../pages/MyPlaylistsPage';
import { playlistService } from '../services/playlistService';
import { songService } from '../services/songService';
import { artistAliasService } from '../services/artistAliasService';

jest.mock('../services/playlistService', () => ({
  playlistService: {
    getAllPlaylists: jest.fn(),
    createPlaylist: jest.fn(),
    updatePlaylist: jest.fn(),
    deletePlaylist: jest.fn(),
  },
}));

jest.mock('../services/songService', () => ({
  songService: {
    getAllSongs: jest.fn(),
  },
}));

jest.mock('../services/artistAliasService', () => ({
  artistAliasService: {
    list: jest.fn(),
  },
}));

// useAuth only keeps the auth context alive here; a no-op stub is enough
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({}) }));

const mockedPlaylist = playlistService as jest.Mocked<typeof playlistService>;
const mockedSong = songService as jest.Mocked<typeof songService>;
const mockedAlias = artistAliasService as jest.Mocked<typeof artistAliasService>;

beforeEach(() => {
  jest.clearAllMocks();
  mockedPlaylist.getAllPlaylists.mockResolvedValue([]);
  mockedSong.getAllSongs.mockResolvedValue([]);
  mockedAlias.list.mockResolvedValue([]);
});

test('a playlist song renders as "Artist — Title"', async () => {
  mockedSong.getAllSongs.mockResolvedValue([
    { uid: 'known-uid', title: 'Sweet Child', artist: "Guns N' Roses" } as never,
  ]);
  mockedPlaylist.getAllPlaylists.mockResolvedValue([
    { uid: 'pl-1', name: 'My set', songUids: ['known-uid'] } as never,
  ]);

  render(<MyPlaylistsPage />);

  expect(await screen.findByText("Guns N' Roses — Sweet Child")).toBeInTheDocument();
});

test('a playlist song with an empty artist renders as just the title, with no leading dash', async () => {
  mockedSong.getAllSongs.mockResolvedValue([
    { uid: 'no-artist-uid', title: 'Untitled Jam', artist: '' } as never,
  ]);
  mockedPlaylist.getAllPlaylists.mockResolvedValue([
    { uid: 'pl-1', name: 'My set', songUids: ['no-artist-uid'] } as never,
  ]);

  render(<MyPlaylistsPage />);

  // The title shows on its own...
  expect(await screen.findByText('Untitled Jam')).toBeInTheDocument();
  // ...and never as the orphaned "- Title" the un-guarded concatenation produced.
  expect(screen.queryByText('- Untitled Jam')).not.toBeInTheDocument();
});

test('Story 5.6: an orphan song UID (deleted song) is hidden, never shown as a raw hash', async () => {
  mockedSong.getAllSongs.mockResolvedValue([
    { uid: 'known-uid', title: 'Sweet Child', artist: "Guns N' Roses" } as never,
  ]);
  mockedPlaylist.getAllPlaylists.mockResolvedValue([
    { uid: 'pl-1', name: 'My set', songUids: ['known-uid', 'orphan-uid-1234'] } as never,
  ]);

  render(<MyPlaylistsPage />);

  // The known song appears once the catalog loads...
  expect(await screen.findByText("Guns N' Roses — Sweet Child")).toBeInTheDocument();
  // ...but the orphan UID is never rendered as a raw hash
  expect(screen.queryByText('orphan-uid-1234')).not.toBeInTheDocument();
});

test('Story 5.6 (review): when the song catalog fails to load, playlist songs are NOT blanked out', async () => {
  // Catalog load fails → we cannot tell orphans from valid songs, so the list
  // must keep showing the reference (degraded), never hide real content.
  mockedSong.getAllSongs.mockRejectedValue(new Error('Failed to load songs'));
  mockedPlaylist.getAllPlaylists.mockResolvedValue([
    { uid: 'pl-1', name: 'My set', songUids: ['known-uid'] } as never,
  ]);

  render(<MyPlaylistsPage />);

  // The reference is still rendered (as its UID, unresolved) rather than vanishing
  expect(await screen.findByText('known-uid')).toBeInTheDocument();
});

describe('#84: the song search of the playlist form finds a song as the Songlist does', () => {
  const openFormAndSearch = async (query: string) => {
    render(<MyPlaylistsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /create playlist/i }));
    fireEvent.change(screen.getByPlaceholderText('Search songs…'), { target: { value: query } });
  };

  test('"acdc" finds AC/DC, and only it', async () => {
    mockedSong.getAllSongs.mockResolvedValue([
      { uid: 's1', title: 'Back in Black', artist: 'AC/DC' } as never,
      { uid: 's2', title: 'Wonderwall', artist: 'Oasis' } as never,
    ]);

    await openFormAndSearch('acdc');

    expect(await screen.findByText('AC/DC — Back in Black')).toBeInTheDocument();
    expect(screen.queryByText('Oasis — Wonderwall')).not.toBeInTheDocument();
  });

  test('an artist alias typed in full ("rhcp") finds its artist', async () => {
    mockedAlias.list.mockResolvedValue([{ uid: 'a1', alias: 'RHCP', artist: 'Red Hot Chili Peppers' }]);
    mockedSong.getAllSongs.mockResolvedValue([
      { uid: 's1', title: 'Otherside', artist: 'Red Hot Chili Peppers' } as never,
      { uid: 's2', title: 'Wonderwall', artist: 'Oasis' } as never,
    ]);

    await openFormAndSearch('rhcp');

    expect(await screen.findByText('Red Hot Chili Peppers — Otherside')).toBeInTheDocument();
    expect(screen.queryByText('Oasis — Wonderwall')).not.toBeInTheDocument();
  });

  test('when the aliases fail to load, search still works and no error shows', async () => {
    mockedAlias.list.mockRejectedValue(new Error('network'));
    mockedSong.getAllSongs.mockResolvedValue([
      { uid: 's1', title: 'Back in Black', artist: 'AC/DC' } as never,
      { uid: 's2', title: 'Wonderwall', artist: 'Oasis' } as never,
    ]);

    await openFormAndSearch('acdc');

    expect(await screen.findByText('AC/DC — Back in Black')).toBeInTheDocument();
    expect(screen.queryByText('Oasis — Wonderwall')).not.toBeInTheDocument();
    expect(screen.queryByText(/error/i)).not.toBeInTheDocument();
  });
});

test('a failed load is announced at once (role="alert") (#128)', async () => {
  mockedPlaylist.getAllPlaylists.mockRejectedValue(new Error('network'));
  render(<MyPlaylistsPage />);
  await screen.findByText("Couldn't load your playlists.");
  expect(screen.getByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load your playlists.");
});

// #224: playlists that didn't load are never shown as "no playlists": the list says so, with Retry.
describe('a failed playlists load (#224)', () => {
  test('says what did not load, with Retry, and never "No playlists yet"', async () => {
    mockedPlaylist.getAllPlaylists.mockRejectedValueOnce(new Error('down'));
    render(<MyPlaylistsPage />);
    expect(await screen.findByText("Couldn't load your playlists.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText(/No playlists yet/)).toBeNull();
    expect(screen.queryByText('Error while loading playlists')).toBeNull();
  });

  test('Retry loads the playlists', async () => {
    mockedPlaylist.getAllPlaylists
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce([{ uid: 'pl-1', name: 'My set', songUids: [] } as never]);
    render(<MyPlaylistsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('My set')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your playlists.")).toBeNull();
  });
});

// #378 / #352: the form's failure shows in it, above its buttons; a delete's in its window.
describe('#378: where the errors show', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  test('a failed Create shows its error in the form, above its buttons', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockedPlaylist.createPlaylist.mockRejectedValue(new Error('500'));
    render(<MyPlaylistsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /create playlist/i }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Warm-up' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    const error = (await screen.findByText("Couldn't save the playlist. Try again.")).closest('[role="alert"]');
    expect(error).not.toBeNull();
    expect(error!.closest('form')).toContainElement(screen.getByRole('button', { name: 'Create' }));
  });

  test('a failed Delete shows its error in the window, which stays open, and keeps the playlist', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockedPlaylist.getAllPlaylists.mockResolvedValue([{ uid: 'pl-1', name: 'My set', songUids: [] } as never]);
    mockedPlaylist.deletePlaylist.mockRejectedValueOnce(new Error('500'));
    render(<MyPlaylistsPage />);
    const row = (await screen.findByText('My set')).closest('tr') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete playlist' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the playlist.");
    expect(screen.getByRole('dialog', { name: 'Delete playlist' })).toBeInTheDocument();
    expect(screen.getByText('My set')).toBeInTheDocument();
  });
});

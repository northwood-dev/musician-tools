import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderSongs } from '../test/renderSongs';

jest.mock('../services/songService', () => ({
  songService: {
    // At least one song so the list + sidebar render (an EMPTY songlist now shows the
    // Catalog "Browse the Catalog" hook instead of the list — story 19.4 / DL-13).
    getAllSongs: jest.fn().mockResolvedValue([{ uid: 'song-1', title: 'Alpha', artist: 'A' }]),
    updateSong: jest.fn().mockResolvedValue({}),
    createSong: jest.fn().mockResolvedValue({}),
    deleteSong: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../services/instrumentService', () => ({
  instrumentService: {
    getAll: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../services/songPlayService', () => ({
  songPlayService: {
    getPlays: jest.fn().mockResolvedValue([]), getLastPlays: jest.fn().mockResolvedValue({}),
    markPlayed: jest.fn().mockResolvedValue({}),
  },
}));

jest.mock('../services/playlistService', () => ({
  playlistService: {
    getAllPlaylists: jest.fn().mockResolvedValue([]),
  },
}));

describe('Songs sidebar persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });

  test('restores collapsed state from localStorage and persists expand', async () => {
    localStorage.setItem('songsSidebarExpanded', 'false');

    renderSongs();

    // Collapsed (desktop rail): the "Expand sidebar" » control is rendered.
    // NB: since 14.3 the full filter content is always in the DOM (CSS-gated by
    // breakpoint), so the collapsed/expanded discriminator is the » rail button,
    // which only renders while collapsed.
    expect(screen.getByLabelText('Expand sidebar')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Expand sidebar'));

    await waitFor(() => expect(screen.queryByLabelText('Expand sidebar')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Collapse sidebar')).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem('songsSidebarExpanded')).toBe('true'));
  });
});

// #287 — the » / « toggles are round icon buttons, like the header's (36 px): a text pill at a
// normal button's width overflowed the 46 px collapsed rail.
test('the sidebar toggles are round 36 px icon buttons, not text pills', async () => {
  localStorage.setItem('songsSidebarExpanded', 'false');
  renderSongs();
  const expand = screen.getByLabelText('Expand sidebar');
  expect(expand).toHaveClass('h-9', 'w-9', 'rounded-full', 'bg-control');
  expect(expand.className).not.toMatch(/\bbtn-/);
  fireEvent.click(expand);
  const collapse = await screen.findByLabelText('Collapse sidebar');
  expect(collapse).toHaveClass('h-9', 'w-9', 'rounded-full', 'bg-control');
  expect(collapse.className).not.toMatch(/\bbtn-/);
});

// #289 — the toggles hold the sidebar icon (one drawing, no arrow arguing with the chevrons of
// the filter modules), and the collapse button comes before the "Filters" title, where the expand
// button stands once collapsed: collapse and expand without moving the mouse.
test('the sidebar toggles hold the sidebar icon; collapse comes before the Filters title', async () => {
  localStorage.setItem('songsSidebarExpanded', 'false');
  renderSongs();
  const expand = screen.getByLabelText('Expand sidebar');
  expect(expand.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(expand).toHaveTextContent('');
  fireEvent.click(expand);
  const collapse = await screen.findByLabelText('Collapse sidebar');
  expect(collapse.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(collapse).toHaveTextContent('');
  const title = screen.getByRole('heading', { name: 'Filters' });
  expect(collapse.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

// #370: a filter restored from the browser on a playlist that no longer exists is dropped once
// the playlists are loaded: the field read "All playlists" over "No songs match your filters".
// A playlist that does exist keeps its filter.
describe('the restored playlist filter', () => {
  const { playlistService } = jest.requireMock('../services/playlistService');
  beforeEach(() => { localStorage.clear(); });
  // The page loads the playlists twice under StrictMode: every load gives the same answer.
  afterEach(() => { playlistService.getAllPlaylists.mockResolvedValue([]); });

  test('is dropped when its playlist is gone', async () => {
    localStorage.setItem('songsPlaylistFilter', 'gone');
    playlistService.getAllPlaylists.mockResolvedValue([{ uid: 'p1', name: 'Gig', songUids: [] }]);
    renderSongs();
    await waitFor(() => expect(localStorage.getItem('songsPlaylistFilter')).toBe(''));
    expect(await screen.findByText('Alpha')).toBeInTheDocument();
  });

  test('is kept when its playlist exists', async () => {
    localStorage.setItem('songsPlaylistFilter', 'p1');
    playlistService.getAllPlaylists.mockResolvedValue([{ uid: 'p1', name: 'Gig', songUids: ['song-1'] }]);
    renderSongs();
    const field = await screen.findByRole('combobox', { name: 'Filter by playlist' });
    await waitFor(() => expect(field).toHaveValue('Gig'));
    expect(localStorage.getItem('songsPlaylistFilter')).toBe('p1');
  });
});

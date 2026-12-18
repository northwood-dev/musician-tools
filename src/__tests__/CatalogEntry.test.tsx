import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { addAsRow } from '../test/addAsRow';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CatalogEntry from '../pages/CatalogEntry';
import CatalogCollection from '../pages/CatalogCollection';
import { catalogService, CatalogNotFoundError } from '../services/catalogService';
import type { Song } from '../services/songService';
import { ROUTER_FUTURE } from '../routerFuture';
import { chooseOption } from '../test/chooseOption';

jest.mock('../services/catalogService', () => {
  const actual = jest.requireActual('../services/catalogService');
  const { makeCatalogServiceMock } = jest.requireActual('../test/catalogServiceMock');
  return { ...actual, catalogService: makeCatalogServiceMock() };
});
const svc = catalogService as jest.Mocked<typeof catalogService>;

const renderAt = (uid: string) => render(
  <MemoryRouter future={ROUTER_FUTURE} initialEntries={[`/catalog/${uid}`]}>
    <Routes>
      <Route path="/catalog/:uid" element={<CatalogEntry />} />
      <Route path="/catalog" element={<div>browse-marker</div>} />
    </Routes>
  </MemoryRouter>
);

beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); });

// ---- #34: "Add as" instrument ----

const ZOMBIE = { uid: 'a', title: 'Zombie', artist: 'The Cranberries' };
const SONG = { uid: 'song-1', title: 'Zombie' } as Song;

const addButton = () => screen.findByRole('button', { name: 'Add "The Cranberries — Zombie" to my songlist' });
const choose = (name: string) => chooseOption(screen.getByLabelText('Add as'), name);

describe('Add as instrument', () => {
  beforeEach(() => {
    svc.getCatalogEntry.mockResolvedValue(ZOMBIE);
    svc.addToSonglist.mockResolvedValue(SONG);
  });

  test('adding sends the chosen instrument', async () => {
    renderAt('a');
    await addButton();
    await choose('Bass');
    fireEvent.click(await addButton());
    await waitFor(() => expect(svc.addToSonglist).toHaveBeenCalledWith('a', 'Bass'));
  });

  test('offers the song form instruments plus No instrument, and asks to choose at first', async () => {
    renderAt('a');
    await addButton();
    const select = screen.getByLabelText('Add as');
    expect(select).toHaveTextContent('Choose an instrument');
    fireEvent.keyDown(select, { key: 'Enter' });
    const options = (await screen.findAllByRole('option')).map(o => o.textContent);
    expect(options).toEqual(expect.arrayContaining(['No instrument', 'Bass', 'Guitar', 'Other']));
  });

  test('adding with nothing chosen sends nothing, and points to the selector with a message', async () => {
    renderAt('a');
    fireEvent.click(await addButton());
    expect(svc.addToSonglist).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an instrument first.');
    expect(screen.getByLabelText('Add as')).toHaveFocus();

    await choose('Bass');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('No instrument is a valid choice: the song is added without an instrument', async () => {
    renderAt('a');
    await addButton();
    await choose('No instrument');
    fireEvent.click(await addButton());
    await waitFor(() => expect(svc.addToSonglist).toHaveBeenCalledWith('a', undefined));
  });

  test.each(['Bass', 'No instrument'])('the choice %s survives a reload', async shown => {
    const first = renderAt('a');
    await addButton();
    await choose(shown);
    first.unmount();

    renderAt('a');
    await addButton();
    expect(screen.getByLabelText('Add as')).toHaveTextContent(shown);
  });

  test('a choice made on this page is the choice on the Collection page', async () => {
    svc.getCollection.mockResolvedValue({ uid: 'col1', name: 'Rock 90s', description: null, songs: [] });
    const first = renderAt('a');
    await addButton();
    await choose('Bass');
    first.unmount();

    render(
      <MemoryRouter future={ROUTER_FUTURE} initialEntries={['/catalog/collections/col1']}>
        <Routes><Route path="/catalog/collections/:uid" element={<CatalogCollection />} /></Routes>
      </MemoryRouter>
    );
    await screen.findByText('Rock 90s');
    expect(screen.getByLabelText('Add as')).toHaveTextContent('Bass');
  });

  test('a remembered value no longer in the list counts as nothing remembered', async () => {
    localStorage.setItem('catalogAddAsInstrument', 'Kazoo');
    renderAt('a');
    await addButton();
    expect(screen.getByLabelText('Add as')).toHaveTextContent('Choose an instrument');
  });

  test('blocked browser storage does not break the page: the choice just is not kept', async () => {
    const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      renderAt('a');
      await addButton();
      await choose('Bass');
      fireEvent.click(await addButton());
      await waitFor(() => expect(svc.addToSonglist).toHaveBeenCalledWith('a', 'Bass'));
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });
});

test('renders the entry detail with intrinsic fields and clickable streaming links', async () => {
  svc.getCatalogEntry.mockResolvedValue({
    uid: 'a', title: 'Zombie', artist: 'The Cranberries', key: 'Em', bpm: 84,
    streamingLinks: [{ label: 'YouTube', url: 'https://youtu.be/x' }],
  });
  renderAt('a');
  await screen.findByText('Zombie');
  expect(screen.getByText('The Cranberries')).toBeInTheDocument();
  expect(screen.getByText('Em')).toBeInTheDocument();
  const link = screen.getByRole('link', { name: 'YouTube' });
  expect(link).toHaveAttribute('href', 'https://youtu.be/x');
  expect(link).toHaveAttribute('target', '_blank');
});

test('a 404 shows a calm not-found + Browse link (deep-link to a removed entry)', async () => {
  svc.getCatalogEntry.mockRejectedValue(new CatalogNotFoundError());
  renderAt('gone');
  await screen.findByText('This song is no longer in the Catalog.');
  expect(screen.getByRole('link', { name: /Browse the Catalog/i })).toBeInTheDocument();
});

// #240: an address that is not an entry's uid (/catalog/suggestions — an API path of its own)
// shows the calm not-found, through the real service, without asking the server.
test('a mistyped address shows the not-found, without asking the server', async () => {
  const real = jest.requireActual('../services/catalogService').catalogService;
  svc.getCatalogEntry.mockImplementation(real.getCatalogEntry);
  const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ pending: 0, suggestions: [] }), { status: 200 }),
  );
  try {
    renderAt('suggestions');
    expect(await screen.findByRole('heading', { name: 'Catalog entry not found' })).toBeInTheDocument();
    expect(screen.getByText('This song is no longer in the Catalog.')).toBeInTheDocument();
    const asked = fetchSpy.mock.calls.map(([url]) => String(url));
    expect(asked.filter(url => url.includes('/catalog'))).toEqual([]); // the Songlist may load; no entry is asked
  } finally {
    fetchSpy.mockRestore();
  }
});

// #367: "Add as" and the button it sets sit on one line, each at its own width (a column flex
// stretched the button).
test('#367: "Add as" and Add to my songlist share a wrapping row, not a stretching column', async () => {
  svc.getCatalogEntry.mockResolvedValue({ uid: 'a', title: 'Zombie', artist: 'The Cranberries' });
  renderAt('a');
  const button = await screen.findByRole('button', { name: /to my songlist/ });
  const row = addAsRow(screen.getByLabelText('Add as'), button);
  expect(row).toHaveClass('flex', 'flex-wrap', 'items-end');
  expect(row).not.toHaveClass('flex-col');
});

// #385 / #352: a failed load says what didn't load, with a Retry that works, under the way back.
test('a failed load says so, with a Retry that loads the entry', async () => {
  svc.getCatalogEntry.mockRejectedValueOnce(new Error('500'));
  svc.getCatalogEntry.mockResolvedValue(ZOMBIE);
  renderAt('a');
  expect((await screen.findByText("Couldn't load the catalog entry.")).closest('[role="alert"]')).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Back to Catalog' })).toHaveAttribute('href', '/catalog');

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { name: 'Zombie' })).toBeInTheDocument();
});

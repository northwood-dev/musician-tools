import { StrictMode, useState } from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CatalogManage from '../pages/CatalogManage';
import { ToastProvider } from '../contexts/ToastProvider';
import { useAuth } from '../contexts/AuthContext';
import { catalogService, CatalogNotFoundError, CollectionNotFoundError } from '../services/catalogService';
import { ROUTER_FUTURE } from '../routerFuture';
import { pressOutside } from '../test/pressOutside';
import { bulkAction } from '../test/bulkAction';

jest.mock('../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
// Complete mock derived from the real service's keys — a page calling one more method
// must never break every test in this file (retro Epic 20 #2).
jest.mock('../services/catalogService', () => {
  const actual = jest.requireActual('../services/catalogService');
  const { makeCatalogServiceMock } = jest.requireActual('../test/catalogServiceMock');
  return { ...actual, catalogService: makeCatalogServiceMock() };
});

const mockedUseAuth = useAuth as jest.Mock;
const cat = catalogService as jest.Mocked<typeof catalogService>;

const twoEntries = {
  items: [
    { uid: 'c1', title: 'Zombie', artist: 'The Cranberries', key: 'Em', mode: 'Minor', timeSignature: '4/4' },
    { uid: 'c2', title: 'Creep', artist: 'Radiohead' },
  ],
  total: 2,
  page: 1,
  limit: 24,
};

// StrictMode so the fetch effect's double-mount can't regress (lesson from 19.4).
const renderManage = () => render(
  <StrictMode>
    <ToastProvider>
      <MemoryRouter future={ROUTER_FUTURE} initialEntries={['/catalog/manage']}>
        <Routes>
          <Route path="/catalog/manage" element={<CatalogManage />} />
          <Route path="/catalog/admin/:uid" element={<div>edit-marker</div>} />
          <Route path="/catalog/admin" element={<div>create-marker</div>} />
          <Route path="/" element={<div>home-marker</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  </StrictMode>
);

// #379: Delete selected's outcome is the recap above the list, as Compose's Remove selected.
const recap = () => screen.findByRole('status', { name: 'Bulk action result' });

beforeEach(() => {
  jest.clearAllMocks();
  mockedUseAuth.mockReturnValue({ user: { uid: 'u1', isCurator: true } });
  cat.listCatalog.mockResolvedValue(twoEntries);
  cat.deleteCatalogEntry.mockResolvedValue(undefined);
});

test('#212: a Suggestions link shows how many suggestions are waiting', async () => {
  cat.getSuggestions.mockResolvedValue({ pending: 3, suggestions: [] });
  renderManage();
  const link = await screen.findByRole('link', { name: 'Suggestions, 3 waiting' });
  expect(link).toHaveAttribute('href', '/catalog/manage/suggestions');
});

test('#212: with nothing waiting, the Suggestions link has no count', async () => {
  cat.getSuggestions.mockResolvedValue({ pending: 0, suggestions: [] });
  renderManage();
  expect(await screen.findByRole('link', { name: 'Suggestions' })).toBeInTheDocument();
});

test('#216: a failed entries list says so, announced, and Retry reloads it', async () => {
  cat.listCatalog.mockRejectedValue(new Error('offline'));
  renderManage();
  expect((await screen.findByText("Couldn't load the Catalog entries.")).closest('[role="alert"]')).not.toBeNull();
  cat.listCatalog.mockResolvedValue(twoEntries);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Zombie')).toBeInTheDocument();
});

test('a curator sees the list of entries + a New entry shortcut', async () => {
  renderManage();
  await screen.findByText('Zombie');
  expect(screen.getByText('Creep')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'New entry' })).toBeInTheDocument();
  // No per-row Edit/Delete buttons anymore.
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
});

test('a non-curator is redirected home — no management list', async () => {
  mockedUseAuth.mockReturnValue({ user: { uid: 'u2', isCurator: false } });
  renderManage();
  expect(await screen.findByText('home-marker')).toBeInTheDocument();
  expect(screen.queryByText('Zombie')).toBeNull();
});

test('clicking a row opens that entry for editing', async () => {
  renderManage();
  await screen.findByText('Zombie');
  fireEvent.click(screen.getByText('Zombie'));
  expect(await screen.findByText('edit-marker')).toBeInTheDocument();
});

test('the bulk bar appears only when entries are selected', async () => {
  renderManage();
  await screen.findByText('Zombie');
  // #363: no bar
  expect(screen.queryByText(/(entry|entries) selected/)).toBeNull();

  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  expect(screen.getByText('1 entry selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Actions' })).toBeInTheDocument();
});

test('bulk delete asks confirmation, then removes the selected rows', async () => {
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  await bulkAction('Delete selected');

  // #357: one entry, counted in proper English, title and message.
  const dialog = await screen.findByRole('dialog', { name: 'Delete 1 catalog entry' });
  expect(within(dialog).getByText(
    'Delete 1 selected entry from the Catalog? Users who already added this song keep their own copy.',
  )).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(cat.deleteCatalogEntry).toHaveBeenCalledWith('c1'));
  await waitFor(() => expect(screen.queryByText('Zombie')).toBeNull());
  expect(screen.getByText('Creep')).toBeInTheDocument();
  expect(await recap()).toHaveTextContent('1 deleted.');
});

test('a failed delete says so in the recap, and the failed entry stays selected for a retry', async () => {
  cat.deleteCatalogEntry.mockRejectedValue(new Error('500'));
  renderManage();
  await screen.findByText('Zombie');
  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  await bulkAction('Delete selected');
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

  const result = await screen.findByRole('alert', { name: 'Bulk action result' });
  expect(result).toHaveTextContent('0 deleted · 1 failed. The failed entries are still selected, so you can retry.');
  expect(screen.getByText('Zombie')).toBeInTheDocument();
  expect(screen.getByLabelText('Select The Cranberries — Zombie')).toBeChecked();
});

test('select-all then delete removes every displayed entry', async () => {
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select all'));
  expect(screen.getByText('2 entries selected')).toBeInTheDocument();
  await bulkAction('Delete selected');
  // #357: two entries, "these songs".
  const dialog = await screen.findByRole('dialog', { name: 'Delete 2 catalog entries' });
  expect(within(dialog).getByText(
    'Delete 2 selected entries from the Catalog? Users who already added these songs keep their own copy.',
  )).toBeInTheDocument();
  // Emptying page 1 now refetches instead of splicing locally, so the mock has to answer what a
  // real server would answer once both entries are gone. Leaving it returning the deleted rows
  // would make this test assert the OLD behaviour rather than the intent ("they disappear").
  cat.listCatalog.mockResolvedValue({ items: [], total: 0, page: 1, limit: 24 });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(cat.deleteCatalogEntry).toHaveBeenCalledWith('c1'));
  expect(cat.deleteCatalogEntry).toHaveBeenCalledWith('c2');
  await waitFor(() => expect(screen.queryByText('Zombie')).toBeNull());
  expect(screen.queryByText('Creep')).toBeNull();
  expect(await recap()).toHaveTextContent('2 deleted.');
});

// Emptying page 1 of a MULTI-page catalog used to be a dead end: the step-back was guarded by
// `page > 1`, so page 1 fell into the local-splice branch — items:[] with no refetch. The
// resulting "This page is empty" screen offers "Back to first page", which patches page to null
// while page is ALREADY 1: the effect deps never change and it never re-runs. Stuck until a
// search or a reload. Pre-existing (19.5), not caused by 22.1.
test('emptying page 1 of a multi-page catalog refetches instead of freezing on an empty page', async () => {
  cat.listCatalog.mockResolvedValue({ ...twoEntries, total: 26 }); // 26 > limit 24 → several pages
  renderManage();
  await screen.findByText('Zombie');
  const callsBeforeDelete = cat.listCatalog.mock.calls.length;

  fireEvent.click(screen.getByLabelText('Select all'));
  await bulkAction('Delete selected');
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(cat.deleteCatalogEntry).toHaveBeenCalledWith('c2'));
  // The whole point: page 1 must ask the server again, so the entries that shifted up from
  // page 2 appear. Without the refetch the user is left on a page nothing can refresh.
  await waitFor(() => expect(cat.listCatalog.mock.calls.length).toBeGreaterThan(callsBeforeDelete));
});

test('Cancel in the confirm dialog deletes nothing', async () => {
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  await bulkAction('Delete selected');
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

  expect(cat.deleteCatalogEntry).not.toHaveBeenCalled();
  expect(screen.getByText('Zombie')).toBeInTheDocument();
});

// AC8 (2nd half): deleting an entry another curator already removed (404) is absorbed.
test('a delete race (404 already gone) still removes the row', async () => {
  cat.deleteCatalogEntry.mockRejectedValue(new CatalogNotFoundError());
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  await bulkAction('Delete selected');
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(cat.deleteCatalogEntry).toHaveBeenCalledWith('c1'));
  await waitFor(() => expect(screen.queryByText('Zombie')).toBeNull());
  expect(screen.getByText('Creep')).toBeInTheDocument();
});

// Review F1: an out-of-range page is never a dead-end — offers a way back.
test('an out-of-range page offers a way back to the first page', async () => {
  cat.listCatalog.mockResolvedValue({ items: [], total: 25, page: 2, limit: 24 });
  render(
    <StrictMode>
      <MemoryRouter future={ROUTER_FUTURE} initialEntries={['/catalog/manage?page=2']}>
        <Routes>
          <Route path="/catalog/manage" element={<CatalogManage />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>
  );
  await screen.findByText('This page is empty.');
  expect(screen.getByRole('button', { name: /Back to first page/i })).toBeInTheDocument();
});

// ---------------------------------------------------------------------------
// Story 22.2 — bulk "Add to collection"
// ---------------------------------------------------------------------------

// Add to collection is the bar's primary action: it never moves into the Actions menu, so it is
// clicked directly (through bulkAction, the await would let the collections' load settle outside
// act). Delete selected, always in the menu, goes through bulkAction.
const twoCollections = [
  { uid: 'col-1', name: 'Beginner classics', songCount: 3 },
  { uid: 'col-2', name: 'Halloween', songCount: 0 },
];

// Select both rows, open the menu, pick a collection, confirm with Add.
const addBothTo = async (collectionName: string) => {
  fireEvent.click(screen.getByLabelText('Select all'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(collectionName) }));
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};

test('the menu is fetched lazily, and REFETCHED on every open (the Collections tab can delete one behind its back)', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  renderManage();
  await screen.findByText('Zombie');

  expect(cat.listCollections).not.toHaveBeenCalled(); // not fetched with the page
  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));

  expect(await screen.findByRole('button', { name: /Beginner classics/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Halloween/ })).toBeInTheDocument();
  expect(cat.listCollections).toHaveBeenCalledTimes(1);

  // Close, reopen: a cached list could offer a collection that no longer exists.
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));
  await waitFor(() => expect(cat.listCollections).toHaveBeenCalledTimes(2));
});

test('a menu that fails to load offers a Retry that reloads it', async () => {
  cat.listCollections.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(twoCollections);
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));

  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('button', { name: /Beginner classics/ })).toBeInTheDocument();
});

test('no collections yet: the menu says so and points to the Collections tab', async () => {
  cat.listCollections.mockResolvedValue([]);
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));

  expect(await screen.findByText(/No collections yet/i)).toBeInTheDocument();
  // ...and the way out is one click, not a dead end.
  fireEvent.click(screen.getByRole('button', { name: 'Create one' }));
  expect(await screen.findByRole('button', { name: 'New collection' })).toBeInTheDocument();
});

test('a successful add reports it and clears the selection', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockResolvedValue('added');
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');

  await waitFor(() => expect(cat.addSongToCollection).toHaveBeenCalledTimes(2));
  expect(cat.addSongToCollection).toHaveBeenCalledWith('col-1', 'c1');
  expect(cat.addSongToCollection).toHaveBeenCalledWith('col-1', 'c2');
  expect(await screen.findByText(/2 added/)).toBeInTheDocument();
  // Everything succeeded -> nothing stays selected, and the bar is gone...
  // #363: no bar
  expect(screen.queryByText(/(entry|entries) selected/)).toBeNull();
  // ...but the recap SURVIVES it (it does not live inside the bar).
  expect(screen.getByRole('status', { name: 'Bulk action result' })).toHaveTextContent(/2 added/);
});

test('an entry that is already a member counts as "already in", never as a failure', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockImplementation(async (_col: string, songUid: string) =>
    songUid === 'c1' ? 'added' : 'already-in');
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');

  const recap = await screen.findByRole('status', { name: 'Bulk action result' });
  expect(recap).toHaveTextContent(/1 added/);
  expect(recap).toHaveTextContent(/1 already in/);
  expect(recap).not.toHaveTextContent(/failed/);
});

test('a fully no-op batch gets its own message, not a degraded "0 added"', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockResolvedValue('already-in');
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');

  const recap = await screen.findByRole('status', { name: 'Bulk action result' });
  expect(recap).toHaveTextContent(/All 2 entries were already in "Beginner classics"/);
  expect(recap).not.toHaveTextContent(/0 added/);
});

test('a partial failure keeps ONLY the failed entries selected, and shouts', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockImplementation(async (_col: string, songUid: string) => {
    if (songUid === 'c2') throw new Error('boom');
    return 'added';
  });
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');

  const recap = await screen.findByRole('alert', { name: 'Bulk action result' }); // failures are assertive
  expect(recap).toHaveTextContent(/1 added/);
  expect(recap).toHaveTextContent(/1 failed/);
  // The batch is replayable: the failed row stays ticked, the successful one does not.
  expect(screen.getByLabelText('Select Radiohead — Creep')).toBeChecked();
  expect(screen.getByLabelText('Select The Cranberries — Zombie')).not.toBeChecked();
  expect(screen.getByText('1 entry selected')).toBeInTheDocument();
});

test('double-clicking Add fires a single batch', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  const releases: Array<() => void> = [];
  cat.addSongToCollection.mockImplementation(() => new Promise(res => { releases.push(() => res('added')); }));
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select all'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));
  fireEvent.click(await screen.findByRole('button', { name: /Beginner classics/ }));
  const addButton = screen.getByRole('button', { name: 'Add' });
  fireEvent.click(addButton);
  fireEvent.click(addButton);

  await waitFor(() => expect(cat.addSongToCollection).toHaveBeenCalledTimes(2)); // 2 entries, ONE batch
  releases.forEach(r => r());
  expect(await screen.findByRole('status', { name: 'Bulk action result' })).toHaveTextContent(/2 added/);
});

test('a deleted collection is named as the cause, and retrying is not suggested', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockRejectedValue(new CollectionNotFoundError());
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');

  const recap = await screen.findByRole('alert', { name: 'Bulk action result' });
  expect(recap).toHaveTextContent(/"Beginner classics" no longer exists/);
  expect(recap).not.toHaveTextContent(/you can retry/);
});

test('Delete selected is frozen while an add batch is in flight', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  // Hold EVERY in-flight call, not just the last one, or the batch never settles.
  const releases: Array<() => void> = [];
  cat.addSongToCollection.mockImplementation(() => new Promise(res => { releases.push(() => res('added')); }));
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');

  // Both bulk paths write the same selection — they must not interleave.
  fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
  expect(await screen.findByRole('menuitem', { name: 'Delete selected' })).toHaveAttribute('aria-disabled', 'true');
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.getByLabelText('Select The Cranberries — Zombie')).toBeDisabled();
  releases.forEach(r => r());
  await waitFor(() => expect(screen.getByRole('status', { name: 'Bulk action result' })).toBeInTheDocument());
});

test('the recap closes as soon as the user makes the next selection', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockImplementation(async (_c: string, uid: string) => {
    if (uid === 'c2') throw new Error('boom');
    return 'added';
  });
  renderManage();
  await screen.findByText('Zombie');

  await addBothTo('Beginner classics');
  await screen.findByRole('alert', { name: 'Bulk action result' });

  // Touching the selection again means the recap no longer describes what is on screen.
  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  await waitFor(() => expect(screen.queryByRole('alert', { name: 'Bulk action result' })).toBeNull());
});

test('Clear selection empties a selection whose rows are no longer displayed', async () => {
  renderManage();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select all'));
  expect(screen.getByText('2 entries selected')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
  expect(screen.queryByText(/entries selected/)).toBeNull();
});

// ---------------------------------------------------------------------------
// Story 24.2 — constat 4 de la code review : le CÂBLAGE des surfaces de page
// ---------------------------------------------------------------------------
// Le formateur partagé est couvert ; le fait que cette page l'appelle vraiment ne l'était pas.
// Supprimer le bloc `if (!mountedRef.current) { … toast.error(…) }` laissait la suite verte.
// La QA navigateur ne peut pas combler ce trou : sans throttle le backend local répond trop vite
// pour qu'on ait le temps de quitter la page, et avec throttle Vite en dev ne charge plus.

function ManagePage() {
  const [onPage, setOnPage] = useState(true);
  return (
    <>
      {onPage ? <CatalogManage /> : <div>page quittée</div>}
      <button onClick={() => setOnPage(false)}>quitter</button>
    </>
  );
}

const renderAbandonable = () => render(
  <StrictMode>
    <ToastProvider>
      <MemoryRouter future={ROUTER_FUTURE} initialEntries={['/catalog/manage']}>
        <Routes>
          <Route path="/catalog/manage" element={<ManagePage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  </StrictMode>
);

test('un lot de suppression abandonné annonce quand même ce qui a été supprimé', async () => {
  // Rien ne se résout tant qu'on ne le décide pas : sinon le lot se termine avant le départ.
  const resolvers: Array<() => void> = [];
  cat.deleteCatalogEntry.mockImplementation(() => new Promise<void>(res => { resolvers.push(() => res()); }));
  cat.listCatalog.mockResolvedValue({ ...twoEntries, total: 2 });

  renderAbandonable();
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select all'));
  await bulkAction('Delete selected');
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(cat.deleteCatalogEntry).toHaveBeenCalled());

  fireEvent.click(screen.getByRole('button', { name: 'quitter' })); // l'utilisateur s'en va
  await act(async () => { resolvers.forEach(r => r()); await Promise.resolve(); });

  // La page est partie, et l'utilisateur apprend malgré tout ce qui a été écrit.
  expect(screen.getByText('page quittée')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText(/You left while entries were being deleted/)).toBeInTheDocument());
});

test('un ajout groupé à une collection, abandonné, annonce quand même ce qui a été ajouté', async () => {
  // Troisième et dernière surface (constat 4 de la review).
  const resolvers: Array<() => void> = [];
  cat.listCollections.mockResolvedValue(twoCollections);
  cat.addSongToCollection.mockImplementation(() => new Promise(res => { resolvers.push(() => res('added')); }));

  renderAbandonable();
  await screen.findByText('Zombie');
  await addBothTo('Beginner classics');
  await waitFor(() => expect(cat.addSongToCollection).toHaveBeenCalled());

  fireEvent.click(screen.getByRole('button', { name: 'quitter' }));
  await act(async () => { resolvers.forEach(r => r()); await Promise.resolve(); });

  expect(screen.getByText('page quittée')).toBeInTheDocument();
  await waitFor(() => expect(
    screen.getByText(/You left while entries were being added to the collection/)
  ).toBeInTheDocument());
});

describe('#135: the Add to collection menu closes like its ✕ on an outside click and on Escape', () => {
  const openAddMenu = async () => {
    cat.listCollections.mockResolvedValue(twoCollections);
    renderManage();
    await screen.findByText('Zombie');
    fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
    fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));
    await screen.findByRole('button', { name: /Beginner classics/ });
  };
  const menuOpen = () => screen.queryByText('Select a collection') !== null;

  test('an outside click closes it', async () => {
    await openAddMenu();
    await pressOutside(screen.getByText('Zombie'));
    expect(menuOpen()).toBe(false);
  });

  test('picking a collection inside leaves it open', async () => {
    await openAddMenu();
    const pick = screen.getByRole('button', { name: /Beginner classics/ });
    fireEvent.mouseDown(pick);
    fireEvent.click(pick);
    expect(menuOpen()).toBe(true);
  });

  test('Escape with focus outside the menu closes it and focuses the button', async () => {
    await openAddMenu();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(menuOpen()).toBe(false);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add to collection' })).toHaveFocus());
  });
});

test('#149: Add to collection is a disclosure, not a menu, and points to its panel', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  renderManage();
  await screen.findByText('Zombie');
  fireEvent.click(screen.getByLabelText('Select The Cranberries — Zombie'));
  const button = screen.getByRole('button', { name: 'Add to collection' });
  fireEvent.click(button);
  await screen.findByRole('button', { name: /Beginner classics/ });

  expect(screen.queryByRole('menu')).toBeNull();
  expect(button).not.toHaveAttribute('aria-haspopup');
  expect(button).toHaveAttribute('aria-expanded', 'true');
  const panel = document.getElementById(button.getAttribute('aria-controls') ?? '');
  expect(panel).not.toBeNull();
  expect(within(panel!).getByRole('button', { name: /Beginner classics/ })).toBeInTheDocument();
});

// #232 review: the search names the artist first, as everywhere else.
test('the search asks for the artist, then the title', async () => {
  renderManage();
  expect(await screen.findByPlaceholderText('Search by artist or title…')).toBeInTheDocument();
});

// #363: the manage page's selection bar (#351): Add to collection blue, its panel above the bar;
// Delete selected in red in the Actions menu; after the list.
test('#363: Add to collection is the blue action opening above; Actions holds Delete selected, in red', async () => {
  cat.listCollections.mockResolvedValue(twoCollections);
  renderManage();
  await screen.findByText('Zombie');
  fireEvent.click(screen.getByLabelText('Select all'));

  const add = screen.getByRole('button', { name: 'Add to collection' });
  expect(add).toHaveClass('btn-primary');
  const bar = add.closest('.sticky')!;
  expect(screen.getByRole('table').compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
  expect(await screen.findByRole('menuitem', { name: 'Delete selected' })).toHaveClass('text-danger');
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

  fireEvent.click(add);
  await screen.findByRole('button', { name: /Beginner classics/ });
  expect(document.querySelector('[data-radix-popper-content-wrapper] [data-side]')).toHaveAttribute('data-side', 'top');
});

// #379 review: a delete that empties page 2 steps back to page 1 — its recap must survive that.
test('a delete that empties a later page keeps its recap after stepping back', async () => {
  cat.listCatalog.mockResolvedValue({ ...twoEntries, total: 26 });
  renderManage();
  await screen.findByText('Zombie');
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(cat.listCatalog).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }), expect.anything()));
  await screen.findByText('Zombie');

  fireEvent.click(screen.getByLabelText('Select all'));
  await bulkAction('Delete selected');
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

  expect(await recap()).toHaveTextContent('2 deleted.');
  await waitFor(() => expect(cat.listCatalog).toHaveBeenLastCalledWith(expect.not.objectContaining({ page: 2 }), expect.anything()));
  expect(screen.getByRole('status', { name: 'Bulk action result' })).toHaveTextContent('2 deleted.');
});

// #363 review: the bar has one place, under the results and before the pagination, rows or not.
describe('#363: where the bar sits', () => {
  test('before the pagination', async () => {
    cat.listCatalog.mockResolvedValue({ ...twoEntries, total: 26 });
    renderManage();
    await screen.findByText('Zombie');
    fireEvent.click(screen.getByLabelText('Select all'));
    const bar = screen.getByRole('button', { name: 'Clear selection' }).closest('.sticky')!;
    expect(bar.compareDocumentPosition(screen.getByRole('button', { name: 'Next' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // A search drops the selection here (QA 2026-08-10); paging keeps it, so a page with no rows
  // can show under a selection made on another one.
  test('a page with no rows keeps the bar and its ✕ for the entries still selected', async () => {
    cat.listCatalog.mockResolvedValue({ ...twoEntries, total: 26 });
    renderManage();
    await screen.findByText('Zombie');
    fireEvent.click(screen.getByLabelText('Select all'));

    cat.listCatalog.mockResolvedValue({ items: [], total: 26, page: 2, limit: 24 });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('This page is empty.');
    expect(screen.getByText('2 entries selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.queryByText(/entries selected/)).toBeNull();
  });
});

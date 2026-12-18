import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CatalogSuggestions from '../pages/CatalogSuggestions';
import { useAuth } from '../contexts/AuthContext';
import { catalogService } from '../services/catalogService';
import type { CatalogSuggestionLine } from '../services/catalogService';
import { ROUTER_FUTURE } from '../routerFuture';
import { ToastProvider } from '../contexts/ToastProvider';

jest.mock('../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../services/catalogService', () => {
  const actual = jest.requireActual('../services/catalogService');
  const { makeCatalogServiceMock } = jest.requireActual('../test/catalogServiceMock');
  return { ...actual, catalogService: makeCatalogServiceMock() };
});

const cat = catalogService as jest.Mocked<typeof catalogService>;
const auth = useAuth as jest.Mock;

const line = (overrides: Partial<CatalogSuggestionLine> & { title?: string; artist?: string } = {}): CatalogSuggestionLine => {
  const { title = 'Wonderwall', artist = 'Oasis', ...rest } = overrides;
  return {
    id: `id-${title}`,
    suggestedBy: 1,
    song: { title, artist, key: 'F#', mode: 'Minor', bpm: 87, timeSignature: '4/4' },
    catalog: null,
    ...rest,
  };
};

const renderPage = () => render(
  <StrictMode>
    <ToastProvider>
      <MemoryRouter future={ROUTER_FUTURE} initialEntries={['/catalog/manage/suggestions']}>
        <Routes>
          <Route path="/catalog/manage/suggestions" element={<CatalogSuggestions />} />
          <Route path="/catalog/admin/:uid" element={<div>admin-marker</div>} />
          <Route path="/" element={<div>home-marker</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  </StrictMode>
);

// The console.error of a rejected confirm (ConfirmDialog logs it) must not leak.
afterEach(() => { jest.restoreAllMocks(); });

// #379: a failure without a window is the red toast (#352).
const errorToast = async (text: string) => {
  const toast = (await screen.findByText(text)).closest('[role="alert"]');
  expect(toast).not.toBeNull();
  expect(toast!.closest('[role="dialog"]')).toBeNull();
};

beforeEach(() => {
  jest.clearAllMocks();
  auth.mockReturnValue({ user: { uid: 'u1', isCurator: true } });
});

// #230: headers that say what the columns hold.
test('the columns are Song, Key · BPM · Time, Suggested by and Status', async () => {
  cat.getSuggestions.mockResolvedValue({ pending: 1, suggestions: [line()] });
  renderPage();
  await screen.findByText('Wonderwall');
  expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Song', 'Key · BPM · Time', 'Suggested by', 'Status', 'Actions']);
});

test('lists one line per suggested song, with how many users suggested it', async () => {
  cat.getSuggestions.mockResolvedValue({ pending: 2, suggestions: [line({ suggestedBy: 3 }), line({ title: 'Zombie', artist: 'The Cranberries' })] });
  renderPage();
  const row = (await screen.findByText('Wonderwall')).closest('tr')!;
  expect(within(row).getByText('Oasis')).toBeInTheDocument();
  expect(within(row).getByText('3 users')).toBeInTheDocument();
  const other = screen.getByText('Zombie').closest('tr')!;
  expect(within(other).getByText('1 user')).toBeInTheDocument();
});

test.each([
  ['nothing in the Catalog yet', null, 'New'],
  ['a draft in progress', { uid: 'd1', published: false }, 'Draft in progress'],
  ['a published entry', { uid: 'c1', published: true }, 'Already in the Catalog'],
])('Status of a song with %s', async (_name, catalog, status) => {
  cat.getSuggestions.mockResolvedValue({ pending: 1, suggestions: [line({ catalog })] });
  renderPage();
  const row = (await screen.findByText('Wonderwall')).closest('tr')!;
  expect(within(row).getByText(status)).toBeInTheDocument();
});

test('an empty queue says so', async () => {
  cat.getSuggestions.mockResolvedValue({ pending: 0, suggestions: [] });
  renderPage();
  expect(await screen.findByText('No suggestions waiting.')).toBeInTheDocument();
});

test('a failed load offers Retry', async () => {
  cat.getSuggestions.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ pending: 0, suggestions: [] });
  renderPage();
  // #216: says what didn't load, announced
  expect((await screen.findByText("Couldn't load the suggestions.")).closest('[role="alert"]')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No suggestions waiting.')).toBeInTheDocument();
});

test('a non-curator is sent home', async () => {
  auth.mockReturnValue({ user: { uid: 'u2', isCurator: false } });
  renderPage();
  expect(await screen.findByText('home-marker')).toBeInTheDocument();
  expect(cat.getSuggestions).not.toHaveBeenCalled();
});

describe('Reject (#213)', () => {
  // The page closes the confirmation last: wait for it, so no update lands after the test.
  const dialogClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  // A queue with state (StrictMode loads it twice on mount, so no "once" answers).
  let waiting: CatalogSuggestionLine[] = [];
  beforeEach(() => {
    waiting = [line()];
    cat.getSuggestions.mockImplementation(async () => ({ pending: waiting.length, suggestions: waiting }));
  });
  const reject = async () => {
    fireEvent.click(within((await screen.findByText('Wonderwall')).closest('tr')!).getByRole('button', { name: 'Reject Oasis — Wonderwall' }));
    // act: a failed reject settles in the same tick as the click.
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reject' })); });
  };

  test('asks first, then removes the line and says it is done', async () => {
    cat.rejectSuggestion.mockImplementation(async () => { waiting = []; return { rejected: 1 }; });
    renderPage();
    fireEvent.click(within((await screen.findByText('Wonderwall')).closest('tr')!).getByRole('button', { name: 'Reject Oasis — Wonderwall' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/aren't told/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/^Reject "Oasis — Wonderwall"\?/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    // #379: the success is the system's toast, raised once the window is closed.
    await waitFor(() => expect(screen.getByRole('status', { name: 'Notification' })).toHaveTextContent('"Oasis — Wonderwall" rejected.'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(cat.rejectSuggestion).toHaveBeenCalledWith('id-Wonderwall');
    expect(await screen.findByText('No suggestions waiting.')).toBeInTheDocument();
    await dialogClosed();
  });

  test('Cancel rejects nothing', async () => {
    renderPage();
    fireEvent.click(within((await screen.findByText('Wonderwall')).closest('tr')!).getByRole('button', { name: 'Reject Oasis — Wonderwall' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(cat.rejectSuggestion).not.toHaveBeenCalled();
    await dialogClosed();
  });

  // #379: a failure shows in the window, which stays open (#352); Cancel then closes it.
  const failedInWindow = async (text: string) => {
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(text);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await dialogClosed();
  };

  test('a suggestion no longer waiting says so in the window and reloads the queue', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { SuggestionGoneError } = jest.requireActual('../services/catalogService');
    cat.rejectSuggestion.mockImplementation(async () => { waiting = []; throw new SuggestionGoneError(); });
    renderPage();
    await reject();
    expect(await screen.findByText('No suggestions waiting.')).toBeInTheDocument();
    await failedInWindow(`Couldn't reject "Oasis — Wonderwall": this suggestion is no longer waiting.`);
  });

  test('a failure says so in the window and keeps the line', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    cat.rejectSuggestion.mockRejectedValue(new Error('down'));
    renderPage();
    await reject();
    await failedInWindow(`Couldn't reject "Oasis — Wonderwall".`);
    expect(screen.getByText('Wonderwall')).toBeInTheDocument();
  });
});

describe('Merge (#214, #236)', () => {
  const dialogFree = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  let waiting: CatalogSuggestionLine[] = [];
  beforeEach(() => {
    waiting = [line({ suggestedBy: 2, catalog: { uid: 'cat-1', published: true, differences: [] } })];
    cat.getSuggestions.mockImplementation(async () => ({ pending: waiting.length, suggestions: waiting }));
  });
  const row = async () => (await screen.findByText('Wonderwall')).closest('tr')!;
  const mergeButton = async () => within(await row()).getByRole('button', { name: 'Merge Oasis — Wonderwall into the Catalog entry' });

  test('the page says what Merge does', async () => {
    renderPage();
    await row();
    expect(screen.getByText(/Merge combines a suggestion with the Catalog entry that already exists/)).toBeInTheDocument();
  });

  test('with no difference, Merge ties the songs to the entry, and the line leaves the queue', async () => {
    cat.mergeSuggestion.mockImplementation(async () => { waiting = []; return { linked: 2, catalogUid: 'cat-1' }; });
    renderPage();
    const button = await mergeButton();
    expect(button).toHaveTextContent('Merge');
    await act(async () => { fireEvent.click(button); });
    expect(cat.mergeSuggestion).toHaveBeenCalledWith('id-Wonderwall', undefined); // no decisions to send
    await waitFor(() => expect(screen.getByRole('status', { name: 'Notification' }))
      .toHaveTextContent('"Oasis — Wonderwall" merged into the Catalog entry (2 songs).'));
    expect(await screen.findByText('No suggestions waiting.')).toBeInTheDocument();
    await dialogFree();
  });

  test('values that differ show a tag', async () => {
    waiting = [line({ catalog: { uid: 'cat-1', published: true, differences: [
      { field: 'bpm', catalog: 94, suggested: [{ value: 120, users: 1 }] },
    ] } })];
    renderPage();
    expect(within(await row()).getByText('Differs from the Catalog')).toBeInTheDocument();
  });

  test('no difference, no tag', async () => {
    renderPage();
    expect(within(await row()).queryByText('Differs from the Catalog')).toBeNull();
  });

  test('only a published entry offers Merge', async () => {
    waiting = [line({ catalog: { uid: 'draft-1', published: false } }), line({ title: 'Zombie', catalog: null })];
    renderPage();
    await screen.findByText('Wonderwall');
    expect(screen.queryByRole('button', { name: /^Merge / })).not.toBeInTheDocument();
  });

  // #237: with differences, Merge opens a dialog where each differing field is decided.
  describe('the Merge into the Catalog entry dialog (#237)', () => {
    const differing = () => line({ suggestedBy: 4, catalog: { uid: 'cat-1', published: true, differences: [
      { field: 'bpm', catalog: 94, suggested: [{ value: 120, users: 2 }, { value: 94, users: 1 }, { value: 118, users: 1 }] },
      { field: 'genre', catalog: ['Rock'], suggested: [{ value: ['Grunge', 'Rock'], users: 1 }] },
    ] } });
    const openDialog = async () => {
      fireEvent.click(await mergeButton());
      return screen.findByRole('dialog', { name: 'Merge into the Catalog entry' });
    };
    beforeEach(() => { waiting = [differing()]; });

    test('one group per differing field: the Catalog value, each other suggested value with its users, and Reject', async () => {
      renderPage();
      const dialog = await openDialog();
      const bpm = within(dialog).getByRole('group', { name: 'BPM' });
      expect(within(bpm).getByText('Catalog: 94')).toBeInTheDocument();
      expect(within(bpm).getAllByRole('radio')).toHaveLength(3);
      for (const name of ['Accept 120 (2 users)', 'Accept 118 (1 user)', 'Reject — keep 94 (1 user)']) {
        expect(within(bpm).getByRole('radio', { name })).not.toBeChecked();
      }
      const genre = within(dialog).getByRole('group', { name: 'Genres' });
      expect(within(genre).getByText('Catalog: Rock')).toBeInTheDocument();
      expect(within(genre).getByRole('radio', { name: 'Accept Grunge, Rock (1 user)' })).toBeInTheDocument();
      expect(within(genre).getByRole('radio', { name: 'Reject — keep Rock' })).toBeInTheDocument();
    });

    // #296: each field box is a plain nested Card, with the brick's default padding (20 px).
    test('each field box is a nested Card with the default padding and none of its own', async () => {
      renderPage();
      const dialog = await openDialog();
      const bpm = within(dialog).getByRole('group', { name: 'BPM' });
      expect(bpm).toHaveClass('bg-surface-nested', 'p-inside-lg');
      expect(bpm).not.toHaveClass('p-inside-md');
    });

    test('an album difference has its own group (#254)', async () => {
      waiting = [line({ suggestedBy: 2, catalog: { uid: 'cat-1', published: true, differences: [
        { field: 'album', catalog: 'Doolittle', suggested: [{ value: 'Surfer Rosa', users: 2 }] },
      ] } })];
      renderPage();
      const dialog = await openDialog();
      const album = within(dialog).getByRole('group', { name: 'Album' });
      expect(within(album).getByText('Catalog: Doolittle')).toBeInTheDocument();
      expect(within(album).getByRole('radio', { name: 'Accept Surfer Rosa (2 users)' })).toBeInTheDocument();
    });

    test('Merge stays disabled until every field is decided, then sends the decisions', async () => {
      cat.mergeSuggestion.mockImplementation(async () => { waiting = []; return { linked: 4, catalogUid: 'cat-1' }; });
      renderPage();
      const dialog = await openDialog();
      const merge = within(dialog).getByRole('button', { name: 'Merge' });
      expect(merge).toBeDisabled();
      fireEvent.click(within(dialog).getByRole('radio', { name: 'Accept 120 (2 users)' }));
      expect(merge).toBeDisabled();
      fireEvent.click(within(dialog).getByRole('radio', { name: 'Reject — keep Rock' }));
      expect(merge).toBeEnabled();
      await act(async () => { fireEvent.click(merge); });
      expect(cat.mergeSuggestion).toHaveBeenCalledWith('id-Wonderwall', { bpm: { accept: 120 }, genre: 'reject' });
      await waitFor(() => expect(screen.getByRole('status', { name: 'Notification' }))
        .toHaveTextContent('"Oasis — Wonderwall" merged into the Catalog entry (4 songs).'));
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    // #234 review (Q2): a suggester who left a value empty is tied with the banner.
    test('says that suggesters who left a value empty will be offered the Catalog value', async () => {
      renderPage();
      const dialog = await openDialog();
      expect(within(dialog).getByText(/left a value empty will be offered the Catalog's value/)).toBeInTheDocument();
    });

    test('Edit the Catalog entry opens the entry form', async () => {
      renderPage();
      const dialog = await openDialog();
      expect(within(dialog).getByRole('link', { name: 'Edit the Catalog entry' })).toHaveAttribute('href', '/catalog/admin/cat-1');
    });

    test('Cancel closes the dialog and merges nothing', async () => {
      renderPage();
      const dialog = await openDialog();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(cat.mergeSuggestion).not.toHaveBeenCalled();
    });
  });

  // #234 review (Q1 b): the group changed under the curator — the server refuses with the
  // differences as they are now, and the dialog shows them, to decide again.
  const CHANGED = 'The suggestions changed: review them again.';
  const nowDiffering = [{ field: 'key' as const, catalog: 'F#', suggested: [{ value: 'A', users: 1 }] }];

  test('values that came to differ meanwhile open the dialog with them', async () => {
    const { SuggestionDifferencesError } = jest.requireActual('../services/catalogService');
    cat.mergeSuggestion.mockRejectedValue(new SuggestionDifferencesError(nowDiffering));
    renderPage();
    const button = await mergeButton();
    await act(async () => { fireEvent.click(button); });
    const dialog = await screen.findByRole('dialog', { name: 'Merge into the Catalog entry' });
    expect(within(dialog).getByText(CHANGED)).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Key' })).toBeInTheDocument();
  });

  test('a group that changed while the dialog was open: the dialog shows it again, choices cleared', async () => {
    const { SuggestionDifferencesError } = jest.requireActual('../services/catalogService');
    waiting = [line({ catalog: { uid: 'cat-1', published: true, differences: [
      { field: 'bpm', catalog: 94, suggested: [{ value: 120, users: 1 }] },
    ] } })];
    cat.mergeSuggestion.mockRejectedValue(new SuggestionDifferencesError([
      ...nowDiffering, { field: 'bpm', catalog: 94, suggested: [{ value: 120, users: 1 }] },
    ]));
    renderPage();
    fireEvent.click(await mergeButton());
    let dialog = await screen.findByRole('dialog', { name: 'Merge into the Catalog entry' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Accept 120 (1 user)' }));
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' })); });
    dialog = await screen.findByRole('dialog', { name: 'Merge into the Catalog entry' });
    expect(await within(dialog).findByText(CHANGED)).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Key' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Accept 120 (1 user)' })).not.toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Merge' })).toBeDisabled();
  });

  test('a group that no longer differs at all: the dialog closes and says so', async () => {
    const { SuggestionDifferencesError } = jest.requireActual('../services/catalogService');
    waiting = [line({ catalog: { uid: 'cat-1', published: true, differences: [
      { field: 'bpm', catalog: 94, suggested: [{ value: 120, users: 1 }] },
    ] } })];
    cat.mergeSuggestion.mockRejectedValue(new SuggestionDifferencesError([]));
    renderPage();
    fireEvent.click(await mergeButton());
    const dialog = await screen.findByRole('dialog', { name: 'Merge into the Catalog entry' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Accept 120 (1 user)' }));
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' })); });
    await dialogFree();
    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
  });

  // Spec story 20.
  test('an entry no longer published says so', async () => {
    const { SuggestionNotPublishedError } = jest.requireActual('../services/catalogService');
    cat.mergeSuggestion.mockRejectedValue(new SuggestionNotPublishedError());
    renderPage();
    const button = await mergeButton();
    await act(async () => { fireEvent.click(button); });
    await errorToast(`Couldn't merge "Oasis — Wonderwall": the Catalog entry is no longer published.`);
  });

  test('a suggestion no longer waiting says so and reloads', async () => {
    const { SuggestionGoneError } = jest.requireActual('../services/catalogService');
    cat.mergeSuggestion.mockImplementation(async () => { waiting = []; throw new SuggestionGoneError(); });
    renderPage();
    const button = await mergeButton();
    await act(async () => { fireEvent.click(button); });
    await errorToast(`Couldn't merge "Oasis — Wonderwall": this suggestion is no longer waiting.`);
    expect(await screen.findByText('No suggestions waiting.')).toBeInTheDocument();
  });

  test('a failure says so and keeps the line', async () => {
    cat.mergeSuggestion.mockRejectedValue(new Error('down'));
    renderPage();
    const button = await mergeButton();
    await act(async () => { fireEvent.click(button); });
    await errorToast(`Couldn't merge "Oasis — Wonderwall".`);
    expect(screen.getByText('Wonderwall')).toBeInTheDocument();
  });

  // #379: from the Merge dialog, a failure shows in it, and it stays open (#352).
  test('a failure from the Merge dialog shows in it, and it stays open', async () => {
    waiting = [line({ catalog: { uid: 'cat-1', published: true, differences: [
      { field: 'bpm', catalog: 94, suggested: [{ value: 120, users: 1 }] },
    ] } })];
    cat.mergeSuggestion.mockRejectedValue(new Error('down'));
    renderPage();
    fireEvent.click(await mergeButton());
    const dialog = await screen.findByRole('dialog', { name: 'Merge into the Catalog entry' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Accept 120 (1 user)' }));
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' })); });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(`Couldn't merge "Oasis — Wonderwall".`);
    expect(screen.getByRole('dialog', { name: 'Merge into the Catalog entry' })).toBeInTheDocument();
  });
});

describe('Review and drafts (#215, #230)', () => {
  let waiting: CatalogSuggestionLine[] = [];
  beforeEach(() => {
    waiting = [line()];
    cat.getSuggestions.mockImplementation(async () => ({ pending: waiting.length, suggestions: waiting }));
  });
  const reviewButton = async () => within((await screen.findByText('Wonderwall')).closest('tr')!).getByRole('button', { name: 'Review Oasis — Wonderwall' });

  test('Review creates a pre-filled draft and opens it with the suggestion', async () => {
    cat.acceptSuggestion.mockResolvedValue({ catalogUid: 'draft-1' });
    renderPage();
    const button = await reviewButton();
    await act(async () => { fireEvent.click(button); });
    expect(cat.acceptSuggestion).toHaveBeenCalledWith('id-Wonderwall');
    expect(await screen.findByText('admin-marker')).toBeInTheDocument();
  });

  test('the page says nothing is published before Publish', async () => {
    renderPage();
    await screen.findByText('Wonderwall');
    expect(screen.getByText(/nothing is published until you click Publish/i)).toBeInTheDocument();
  });

  test('a draft in progress offers Review, which opens that draft, and not Merge', async () => {
    waiting = [line({ catalog: { uid: 'draft-1', published: false } })];
    renderPage();
    const row = (await screen.findByText('Wonderwall')).closest('tr')!;
    expect(within(row).getByRole('link', { name: 'Review Oasis — Wonderwall' })).toHaveAttribute('href', '/catalog/admin/draft-1?suggestion=id-Wonderwall');
    expect(within(row).queryByRole('link', { name: /^Open the draft/ })).toBeNull();
    expect(within(row).queryByRole('button', { name: /^Merge / })).toBeNull();
  });

  test('a song already published offers Merge, not Review', async () => {
    waiting = [line({ catalog: { uid: 'cat-1', published: true } })];
    renderPage();
    const row = (await screen.findByText('Wonderwall')).closest('tr')!;
    expect(within(row).getByRole('button', { name: /^Merge / })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /^Review / })).toBeNull();
    expect(within(row).queryByRole('link', { name: /^Review / })).toBeNull();
  });

  test("a failure says so with the button's own word, and keeps the line", async () => {
    cat.acceptSuggestion.mockRejectedValue(new Error('down'));
    renderPage();
    const button = await reviewButton();
    await act(async () => { fireEvent.click(button); });
    await errorToast(`Couldn't review "Oasis — Wonderwall".`);
    expect(screen.getByText('Wonderwall')).toBeInTheDocument();
  });

  test('a song that reached the Catalog meanwhile says so and reloads', async () => {
    const { SuggestionInCatalogError } = jest.requireActual('../services/catalogService');
    cat.acceptSuggestion.mockImplementation(async () => {
      waiting = [line({ catalog: { uid: 'cat-1', published: true } })];
      throw new SuggestionInCatalogError('cat-1');
    });
    renderPage();
    const button = await reviewButton();
    await act(async () => { fireEvent.click(button); });
    await errorToast(`Couldn't review "Oasis — Wonderwall": this song is already in the Catalog.`);
    expect(await screen.findByText('Already in the Catalog')).toBeInTheDocument();
  });
});

describe('The song name (#230)', () => {
  let waiting: CatalogSuggestionLine[] = [];
  beforeEach(() => {
    waiting = [line()];
    cat.getSuggestions.mockImplementation(async () => ({ pending: waiting.length, suggestions: waiting }));
  });
  const songCell = async () => (await screen.findByText('Wonderwall')).closest('td')!;

  test('shows the artist before the title', async () => {
    renderPage();
    expect((await songCell()).textContent).toMatch(/^Oasis.*Wonderwall$/);
  });

  test('on a new song, opens a pre-filled draft as Review does', async () => {
    cat.acceptSuggestion.mockResolvedValue({ catalogUid: 'draft-1' });
    renderPage();
    const name = within(await songCell()).getByRole('button', { name: 'Open Oasis — Wonderwall' });
    await act(async () => { fireEvent.click(name); });
    expect(cat.acceptSuggestion).toHaveBeenCalledWith('id-Wonderwall');
    expect(await screen.findByText('admin-marker')).toBeInTheDocument();
  });

  test('on a draft in progress, opens that draft', async () => {
    waiting = [line({ catalog: { uid: 'draft-1', published: false } })];
    renderPage();
    expect(within(await songCell()).getByRole('link', { name: 'Open Oasis — Wonderwall' }))
      .toHaveAttribute('href', '/catalog/admin/draft-1?suggestion=id-Wonderwall');
  });

  test('on a song already in the Catalog, opens its published entry', async () => {
    waiting = [line({ catalog: { uid: 'cat-1', published: true } })];
    renderPage();
    expect(within(await songCell()).getByRole('link', { name: 'Open Oasis — Wonderwall' }))
      .toHaveAttribute('href', '/catalog/cat-1');
  });
});

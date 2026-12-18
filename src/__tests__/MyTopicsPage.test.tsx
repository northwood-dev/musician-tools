import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { leavePage, renderPageWithLeaveLink } from '../testUtils/renderPageWithLeaveLink';
import MyTopicsPage from '../pages/MyTopicsPage';
import { topicService, type Topic } from '../services/topicService';
import { ROUTER_FUTURE } from '../routerFuture';
import { ToastProvider } from '../contexts/ToastProvider';

jest.mock('../services/topicService', () => ({
  topicService: {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  },
}));

const mockedService = topicService as jest.Mocked<typeof topicService>;

const existingTopic: Topic = { uid: 't1', name: 'Pentatonic scale', category: 'Technique' };

function LocationProbe() {
  const { search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="search">{search}</output>
      <button type="button" onClick={() => navigate('/my-topics?edit=t2')}>Follow another link</button>
      <button type="button" onClick={() => navigate('/my-topics?edit=t1')}>Follow a link to the first topic</button>
    </>
  );
}

// #16: the page reads ?edit=<uid>, so it renders under a router.
function renderPage(path = '/my-topics') {
  return render(
    <ToastProvider>
    <MemoryRouter future={ROUTER_FUTURE} initialEntries={[path]}>
      <MyTopicsPage />
      <LocationProbe />
    </MemoryRouter>
    </ToastProvider>
  );
}

// The console.error silencing of the failure tests must not leak, even when one fails.
afterEach(() => { jest.restoreAllMocks(); });

beforeEach(() => {
  jest.clearAllMocks();
  mockedService.getAll.mockResolvedValue([existingTopic]);
});

test('loads and displays existing topics', async () => {
  renderPage();

  expect(await screen.findByText('Pentatonic scale')).toBeInTheDocument();
  expect(screen.getByText('Technique')).toBeInTheDocument();
});

test('shows empty state when no topics exist', async () => {
  mockedService.getAll.mockResolvedValue([]);
  renderPage();

  expect(await screen.findByText('No topics saved yet.')).toBeInTheDocument();
});

test('submitting the form creates a topic and shows it immediately', async () => {
  const created: Topic = { uid: 't2', name: 'Walking bass', category: 'Technique' };
  mockedService.create.mockResolvedValue(created);

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Walking bass' } });
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Technique' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  await waitFor(() => {
    expect(mockedService.create).toHaveBeenCalledWith({ name: 'Walking bass', category: 'Technique' });
  });
  expect(await screen.findByText('Walking bass')).toBeInTheDocument();
});

test('Add button is disabled while the name is empty', async () => {
  renderPage();
  await screen.findByText('Pentatonic scale');

  const addButton = screen.getByRole('button', { name: 'Add' });
  expect(addButton).toBeDisabled();

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Chord tones' } });
  expect(addButton).not.toBeDisabled();

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: '   ' } });
  expect(addButton).toBeDisabled();
});

// #378: under the Add bar, in its card — not in a banner at the top of the page.
test('a failed Add shows its error under the Add bar', async () => {
  mockedService.create.mockRejectedValue(new Error('Failed to create topic'));

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Modes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  const error = (await screen.findByText("Couldn't add the topic. Try again.")).closest('[role="alert"]');
  expect(error).not.toBeNull();
  expect(error!.previousElementSibling).toContainElement(screen.getByRole('button', { name: 'Add' }));
});

test('clears the Add error when a retry succeeds', async () => {
  mockedService.create.mockRejectedValueOnce(new Error('Failed to create topic'));
  mockedService.create.mockResolvedValueOnce({ uid: 't3', name: 'Modes' });

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Modes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByText("Couldn't add the topic. Try again.")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Modes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  expect(await screen.findByText('Modes')).toBeInTheDocument();
  expect(screen.queryByText("Couldn't add the topic. Try again.")).not.toBeInTheDocument();
});

test('shows a duplicate-specific message on 409', async () => {
  mockedService.create.mockRejectedValue(new Error('Topic already exists'));

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Pentatonic scale' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  expect(await screen.findByText("Couldn't add the topic: it already exists.")).toBeInTheDocument();
});

test('#222: a failed load says so once, in the list, announced, never as empty; Retry reloads', async () => {
  mockedService.getAll.mockRejectedValue(new Error('Failed to fetch topics'));

  renderPage();

  expect(await screen.findByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load your topics.");
  expect(screen.queryByText('Failed to load topics')).toBeNull(); // no banner for a load
  expect(screen.queryByText('Topics could not be loaded.')).toBeNull(); // no second message
  expect(screen.queryByText('No topics saved yet.')).not.toBeInTheDocument();

  mockedService.getAll.mockResolvedValue([{ uid: 't1', name: 'Pentatonic scale' } as never]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Pentatonic scale')).toBeInTheDocument();
});

test('Edit opens an inline editor pre-filled with the topic values', async () => {
  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.click(screen.getByRole('button', { name: 'Edit Pentatonic scale' }));

  expect(screen.getByLabelText('Edit name')).toHaveValue('Pentatonic scale');
  expect(screen.getByLabelText('Edit category')).toHaveValue('Technique');
});

test('Save calls update and refreshes the row', async () => {
  const updated: Topic = { uid: 't1', name: 'Minor pentatonic', category: 'Scales' };
  mockedService.update.mockResolvedValue(updated);

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.click(screen.getByRole('button', { name: 'Edit Pentatonic scale' }));
  fireEvent.change(screen.getByLabelText('Edit name'), { target: { value: 'Minor pentatonic' } });
  fireEvent.change(screen.getByLabelText('Edit category'), { target: { value: 'Scales' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalledWith('t1', { name: 'Minor pentatonic', category: 'Scales' });
  });
  expect(await screen.findByText('Minor pentatonic')).toBeInTheDocument();
  expect(screen.queryByText('Pentatonic scale')).not.toBeInTheDocument();
});

test('Cancel closes the editor without calling update', async () => {
  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.click(screen.getByRole('button', { name: 'Edit Pentatonic scale' }));
  fireEvent.change(screen.getByLabelText('Edit name'), { target: { value: 'Something else' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(mockedService.update).not.toHaveBeenCalled();
  expect(screen.getByText('Pentatonic scale')).toBeInTheDocument();
  expect(screen.queryByLabelText('Edit name')).not.toBeInTheDocument();
});

test('shows a duplicate-specific message when a rename hits 409', async () => {
  mockedService.update.mockRejectedValue(new Error('Topic already exists'));

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.click(screen.getByRole('button', { name: 'Edit Pentatonic scale' }));
  fireEvent.change(screen.getByLabelText('Edit name'), { target: { value: 'Walking bass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText("Couldn't save the topic: it already exists.")).toBeInTheDocument();
});

test('Delete asks for confirmation before removing', async () => {
  mockedService.remove.mockResolvedValue(undefined);

  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.click(screen.getByRole('button', { name: 'Delete Pentatonic scale' }));
  expect(screen.getByText('Are you sure you want to delete "Pentatonic scale"?')).toBeInTheDocument();
  expect(mockedService.remove).not.toHaveBeenCalled();

  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  // #378: a second press while the request runs does not fire a duplicate DELETE (the window
  // guards it), and the window closes once the delete went through.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(mockedService.remove).toHaveBeenCalledWith('t1');
  expect(mockedService.remove).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Pentatonic scale')).not.toBeInTheDocument();
});

// #378 / #352: the window sits in the top layer, so its error shows in it; it stays open.
test('a failed Delete shows its error in the window, which stays open, and keeps the topic', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockedService.remove.mockRejectedValueOnce(new Error('500'));
  renderPage();
  await screen.findByText('Pentatonic scale');
  fireEvent.click(screen.getByRole('button', { name: 'Delete Pentatonic scale' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the topic.");
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getAllByText('Pentatonic scale').length).toBeGreaterThan(0);
});

test('cancelling the confirmation dialog keeps the topic', async () => {
  renderPage();
  await screen.findByText('Pentatonic scale');

  fireEvent.click(screen.getByRole('button', { name: 'Delete Pentatonic scale' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

  expect(mockedService.remove).not.toHaveBeenCalled();
  expect(screen.getByText('Pentatonic scale')).toBeInTheDocument();
});

test('8.2: the system topic shows no Edit/Delete actions, just a System badge', async () => {
  mockedService.getAll.mockResolvedValue([
    { uid: 'sys', name: 'Free practice', category: null, isSystem: true },
    existingTopic,
  ]);

  renderPage();
  await screen.findByText('Free practice');

  // The system row exposes neither action...
  expect(screen.queryByRole('button', { name: 'Edit Free practice' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete Free practice' })).not.toBeInTheDocument();
  expect(screen.getByText('System')).toBeInTheDocument();

  // ...while a normal topic keeps both
  expect(screen.getByRole('button', { name: 'Edit Pentatonic scale' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete Pentatonic scale' })).toBeInTheDocument();
});

describe('#16: ?edit=<uid> deep link from the session history', () => {
  const scrollSpy = jest.fn();
  beforeEach(() => {
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scrollSpy;
  });
  afterEach(() => {
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  test('opens that topic in edit mode, scrolls to it and consumes ?edit=', async () => {
    renderPage('/my-topics?edit=t1');

    expect(await screen.findByLabelText('Edit name')).toHaveValue('Pentatonic scale');
    expect(scrollSpy).toHaveBeenCalled();
    // Consumed on arrival: a reload never reopens the editor.
    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
  });

  test('#218 review: a link that met a failed load still opens its topic after Retry', async () => {
    mockedService.getAll.mockRejectedValueOnce(new Error('down'));
    renderPage('/my-topics?edit=t1');
    await screen.findByText("Couldn't load your topics.");
    expect(screen.getByLabelText('search')).toHaveTextContent('?edit=t1'); // not consumed by the failure

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByLabelText('Edit name')).toHaveValue('Pentatonic scale');
    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
  });

  test('a second deep link while on the page opens that topic too', async () => {
    mockedService.getAll.mockResolvedValue([existingTopic, { uid: 't2', name: 'Walking bass' }]);
    renderPage('/my-topics?edit=t1');
    await screen.findByLabelText('Edit name');

    fireEvent.click(screen.getByRole('button', { name: 'Follow another link' }));

    await waitFor(() => expect(screen.getByLabelText('Edit name')).toHaveValue('Walking bass'));
    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
  });

  test('an unknown uid just shows the page and drops ?edit=', async () => {
    renderPage('/my-topics?edit=gone');

    expect(await screen.findByText('Pentatonic scale')).toBeInTheDocument();
    expect(screen.queryByLabelText('Edit name')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
  });

  test('the system topic is scrolled to but not opened (it is not editable)', async () => {
    mockedService.getAll.mockResolvedValue([existingTopic, { uid: 'sys', name: 'Free practice', isSystem: true }]);
    renderPage('/my-topics?edit=sys');

    expect(await screen.findByText('Free practice')).toBeInTheDocument();
    await waitFor(() => expect(scrollSpy).toHaveBeenCalled());
    expect(screen.queryByLabelText('Edit name')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
  });
});

describe('#44: what you type in an open row is kept', () => {
  const walkingBass: Topic = { uid: 't2', name: 'Walking bass', category: 'Rhythm' };

  beforeEach(() => {
    mockedService.getAll.mockResolvedValue([existingTopic, walkingBass]);
  });

  async function openRow(name: string) {
    const edit = await screen.findByRole('button', { name: `Edit ${name}` });
    await act(async () => {
      fireEvent.click(edit);
    });
  }

  const typeName = (value: string) => fireEvent.change(screen.getByLabelText('Edit name'), { target: { value } });
  const typeCategory = (value: string) => fireEvent.change(screen.getByLabelText('Edit category'), { target: { value } });

  test('Edit on another row saves the open row, then opens the other one', async () => {
    mockedService.update.mockResolvedValue({ ...existingTopic, category: 'Scales' });
    renderPage();
    await openRow('Pentatonic scale');

    typeCategory('Scales');
    await openRow('Walking bass');

    await waitFor(() => expect(screen.getByLabelText('Edit name')).toHaveValue('Walking bass'));
    expect(mockedService.update).toHaveBeenCalledTimes(1);
    expect(mockedService.update).toHaveBeenCalledWith('t1', { name: 'Pentatonic scale', category: 'Scales' });
    expect(screen.getByText('Scales')).toBeInTheDocument();
  });

  test('a ?edit= link arriving while a row is open saves that row first', async () => {
    mockedService.update.mockResolvedValue({ ...existingTopic, category: 'Scales' });
    renderPage();
    await openRow('Pentatonic scale');

    typeCategory('Scales');
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = jest.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Follow another link' }));

    await waitFor(() => expect(screen.getByLabelText('Edit name')).toHaveValue('Walking bass'));
    expect(mockedService.update).toHaveBeenCalledTimes(1);
    expect(mockedService.update).toHaveBeenCalledWith('t1', { name: 'Pentatonic scale', category: 'Scales' });
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  test('with nothing changed, moving rows sends no save', async () => {
    renderPage();
    await openRow('Pentatonic scale');
    await openRow('Walking bass');

    await waitFor(() => expect(screen.getByLabelText('Edit name')).toHaveValue('Walking bass'));
    expect(mockedService.update).not.toHaveBeenCalled();
  });

  test('an empty name stays on the row and says the name is required', async () => {
    renderPage();
    await openRow('Pentatonic scale');

    typeName(' ');
    await openRow('Walking bass');

    expect(await screen.findByText("The name can't be empty.")).toBeInTheDocument();
    expect(screen.getByLabelText('Edit category')).toHaveValue('Technique');
    expect(mockedService.update).not.toHaveBeenCalled();
  });

  test('a failed save stays on the row, keeps what was typed and shows the error', async () => {
    mockedService.update.mockRejectedValue(new Error("Couldn't save the topic."));
    renderPage();
    await openRow('Pentatonic scale');

    typeCategory('Scales');
    await openRow('Walking bass');

    expect(await screen.findByText("Couldn't save the topic.")).toBeInTheDocument();
    expect(screen.getByLabelText('Edit category')).toHaveValue('Scales');
  });

  test('a name already taken stays on the row and says so', async () => {
    mockedService.update.mockRejectedValue(new Error('Topic already exists'));
    renderPage();
    await openRow('Pentatonic scale');

    typeName('Walking bass');
    await openRow('Walking bass');

    expect(await screen.findByText("Couldn't save the topic: it already exists.")).toBeInTheDocument();
    expect(screen.getByLabelText('Edit category')).toHaveValue('Technique');
  });

  test('during a save the table stays visible and the row being saved is disabled', async () => {
    let finishSave: (value: Topic) => void = () => {};
    mockedService.update.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    renderPage();
    await openRow('Pentatonic scale');

    typeCategory('Scales');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
    expect(screen.getByText('Walking bass')).toBeInTheDocument();
    expect(screen.getByLabelText('Edit category')).toBeDisabled();

    await act(async () => { finishSave({ ...existingTopic, category: 'Scales' }); });
    await waitFor(() => expect(screen.queryByLabelText('Edit name')).not.toBeInTheDocument());
  });

  test('a ?edit= link to the row already open keeps what was typed', async () => {
    renderPage();
    await openRow('Pentatonic scale');

    typeCategory('Scales');
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = jest.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Follow a link to the first topic' }));

    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
    expect(screen.getByLabelText('Edit category')).toHaveValue('Scales');
    expect(mockedService.update).not.toHaveBeenCalled();
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  test('a ?edit= link arriving during a save opens its row once the save is done', async () => {
    let finishSave: (value: Topic) => void = () => {};
    mockedService.update.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    renderPage();
    await openRow('Pentatonic scale');

    typeCategory('Scales');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = jest.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Follow another link' }));
    await act(async () => { finishSave({ ...existingTopic, category: 'Scales' }); });

    await waitFor(() => expect(screen.getByLabelText('Edit name')).toHaveValue('Walking bass'));
    await waitFor(() => expect(screen.getByLabelText('search')).toHaveTextContent(/^$/));
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  test('a ?edit= link that can not leave the open row does not scroll away from it', async () => {
    const scrollSpy = jest.fn();
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scrollSpy;
    renderPage();
    await openRow('Pentatonic scale');

    typeName('');
    fireEvent.click(screen.getByRole('button', { name: 'Follow another link' }));

    expect(await screen.findByText("The name can't be empty.")).toBeInTheDocument();
    expect(scrollSpy).not.toHaveBeenCalled();
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  test('Add is disabled during a row save', async () => {
    let finishSave: (value: Topic) => void = () => {};
    mockedService.update.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    renderPage();
    await openRow('Pentatonic scale');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Modes' } });
    typeCategory('Scales');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await act(async () => { finishSave({ ...existingTopic, category: 'Scales' }); });
  });

  test('Cancel clears the error of the row', async () => {
    renderPage();
    await openRow('Pentatonic scale');

    typeName('');
    await openRow('Walking bass');
    await screen.findByText("The name can't be empty.");
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText("The name can't be empty.")).not.toBeInTheDocument();
  });

  describe('leaving the page', () => {
    test('saves the open row', async () => {
      mockedService.update.mockResolvedValue({ ...existingTopic, category: 'Scales' });
      renderPageWithLeaveLink(<MyTopicsPage />);
      await openRow('Pentatonic scale');

      typeCategory('Scales');
      await leavePage();

      await waitFor(() => {
        expect(mockedService.update).toHaveBeenCalledWith('t1', { name: 'Pentatonic scale', category: 'Scales' });
      });
    });

    test('sends no save when nothing changed', async () => {
      renderPageWithLeaveLink(<MyTopicsPage />);
      await openRow('Pentatonic scale');

      await leavePage();

      expect(mockedService.update).not.toHaveBeenCalled();
    });

    test('with an empty name, saves the other fields and keeps the previous name', async () => {
      mockedService.update.mockResolvedValue({ ...existingTopic, category: 'Scales' });
      renderPageWithLeaveLink(<MyTopicsPage />);
      await openRow('Pentatonic scale');

      typeName('');
      typeCategory('Scales');
      await leavePage();

      await waitFor(() => {
        expect(mockedService.update).toHaveBeenCalledWith('t1', { name: undefined, category: 'Scales' });
      });
    });

    test('a failed save shows a global toast', async () => {
      mockedService.update.mockRejectedValue(new Error("Couldn't save the topic."));
      renderPageWithLeaveLink(<MyTopicsPage />);
      await openRow('Pentatonic scale');

      typeCategory('Scales');
      await leavePage();

      expect(await screen.findByText("Couldn't save your topic changes.")).toBeInTheDocument();
    });
  });
});

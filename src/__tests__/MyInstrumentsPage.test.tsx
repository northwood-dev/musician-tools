import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { leavePage, renderPageWithLeaveLink } from '../testUtils/renderPageWithLeaveLink';
import MyInstrumentsPage from '../pages/MyInstrumentsPage';
import { instrumentService, type Instrument } from '../services/instrumentService';
import { ROUTER_FUTURE } from '../routerFuture';
import { chooseOption } from '../test/chooseOption';
import { ToastProvider } from '../contexts/ToastProvider';

jest.mock('../services/instrumentService', () => ({
  instrumentService: {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  },
}));

const mockedService = instrumentService as jest.Mocked<typeof instrumentService>;

const jazzBass: Instrument = { uid: 'i1', name: 'Jazz Bass', type: 'Bass', brand: 'Fender', model: 'Player' };

function renderPage() {
  return render(
    <ToastProvider>
    <MemoryRouter future={ROUTER_FUTURE}>
      <MyInstrumentsPage />
    </MemoryRouter>
    </ToastProvider>
  );
}

async function openRow(name: string) {
  const row = (await screen.findByText(name)).closest('tr') as HTMLElement;
  // Opening a row first saves the open one, so it lands after the click's async work.
  await act(async () => {
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedService.getAll.mockResolvedValue([jazzBass]);
});

test('clearing a field and pressing Save really clears it', async () => {
  mockedService.update.mockResolvedValue({ ...jazzBass, brand: '' });
  renderPage();
  await openRow('Jazz Bass');

  fireEvent.change(screen.getByDisplayValue('Fender'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalledWith('i1', { name: 'Jazz Bass', type: 'Bass', brand: '', model: 'Player' });
  });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument());
  expect(screen.queryByText('Fender')).not.toBeInTheDocument();
});

// #304: the type menus are the Select brick; the type is optional, so "No type" clears it.
test('the add form sends the type chosen in its menu, then returns to its prompt', async () => {
  mockedService.create.mockResolvedValue({ uid: 'i2', name: 'Upright', type: 'Bass' });
  renderPage();
  await screen.findByText('Jazz Bass');

  const typeMenu = screen.getByRole('combobox', { name: 'Type' });
  expect(typeMenu).toHaveTextContent('Select type');
  await chooseOption(typeMenu, 'Bass');
  fireEvent.change(screen.getByPlaceholderText('Name (ex. 5 strings bass)'), { target: { value: 'Upright' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  await waitFor(() => {
    expect(mockedService.create).toHaveBeenCalledWith({ name: 'Upright', type: 'Bass', brand: undefined, model: undefined });
  });
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Type' })).toHaveTextContent('Select type'));
});

test('the type of a row can be changed, and cleared with "No type"', async () => {
  mockedService.update.mockResolvedValue({ ...jazzBass, type: '' });
  renderPage();
  await openRow('Jazz Bass');

  const row = screen.getByRole('button', { name: 'Save' }).closest('tr') as HTMLElement;
  const typeMenu = within(row).getByRole('combobox', { name: 'Type' });
  expect(typeMenu).toHaveTextContent('Bass');
  await chooseOption(typeMenu, 'Guitar');
  expect(typeMenu).toHaveTextContent('Guitar');
  await chooseOption(typeMenu, 'No type');
  expect(typeMenu).toHaveTextContent('Select type');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(mockedService.update).toHaveBeenCalledWith('i1', { name: 'Jazz Bass', type: '', brand: 'Fender', model: 'Player' });
  });
});

test('a row whose type is not in the list still shows that type', async () => {
  mockedService.getAll.mockResolvedValue([{ ...jazzBass, type: 'Banjo' }]);
  renderPage();
  await openRow('Jazz Bass');

  const row = screen.getByRole('button', { name: 'Save' }).closest('tr') as HTMLElement;
  expect(within(row).getByRole('combobox', { name: 'Type' })).toHaveTextContent('Banjo');
});

test('during a save the table stays visible and the row being saved is disabled', async () => {
  mockedService.getAll.mockResolvedValue([jazzBass, { uid: 'i2', name: 'Telecaster' }]);
  let finishSave: (value: Instrument) => void = () => {};
  mockedService.update.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
  renderPage();
  await openRow('Jazz Bass');

  fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
  expect(screen.getByText('Telecaster')).toBeInTheDocument();
  expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  expect(screen.getByDisplayValue('Fender')).toBeDisabled();

  finishSave(jazzBass);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument());
});

test('a failed Save keeps the row open with what was typed and shows the error', async () => {
  mockedService.update.mockRejectedValue(new Error('Failed to update instrument'));
  renderPage();
  await openRow('Jazz Bass');

  fireEvent.change(screen.getByDisplayValue('Fender'), { target: { value: 'Squier' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText("Couldn't save the instrument.")).toBeInTheDocument();
  expect(screen.getByDisplayValue('Squier')).toBeInTheDocument();
});

test('the initial load shows the loading state', async () => {
  renderPage();

  expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  expect(await screen.findByText('Jazz Bass')).toBeInTheDocument();
});

describe('#43: moving to another row', () => {
  const telecaster: Instrument = { uid: 'i2', name: 'Telecaster', type: 'Guitar', brand: 'Fender', model: 'Standard' };

  beforeEach(() => {
    mockedService.getAll.mockResolvedValue([jazzBass, telecaster]);
  });

  test('Edit on another row saves the open row, then opens the other one', async () => {
    mockedService.update.mockResolvedValue({ ...jazzBass, model: 'Vintage' });
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    await openRow('Telecaster');

    await waitFor(() => expect(screen.getByDisplayValue('Standard')).toBeInTheDocument());
    expect(mockedService.update).toHaveBeenCalledTimes(1);
    expect(mockedService.update).toHaveBeenCalledWith('i1', { name: 'Jazz Bass', type: 'Bass', brand: 'Fender', model: 'Vintage' });
    expect(screen.getByText('Vintage')).toBeInTheDocument();
  });
  test('with nothing changed, moving rows sends no save', async () => {
    renderPage();
    await openRow('Jazz Bass');
    await openRow('Telecaster');

    await waitFor(() => expect(screen.getByDisplayValue('Standard')).toBeInTheDocument());
    expect(mockedService.update).not.toHaveBeenCalled();
  });

  test('an empty name stays on the row and says the name is required', async () => {
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Jazz Bass'), { target: { value: '  ' } });
    await openRow('Telecaster');

    expect(await screen.findByText("The name can't be empty.")).toBeInTheDocument();
    expect(screen.getByDisplayValue('Player')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Standard')).not.toBeInTheDocument();
    expect(mockedService.update).not.toHaveBeenCalled();
  });
  test('a failed save stays on the row, keeps what was typed and shows the error', async () => {
    mockedService.update.mockRejectedValue(new Error('Failed to update instrument'));
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    await openRow('Telecaster');

    expect(await screen.findByText("Couldn't save the instrument.")).toBeInTheDocument();
    expect(screen.getByDisplayValue('Vintage')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Standard')).not.toBeInTheDocument();
  });

  // #378 review: a fresh outcome replaces the old error (#352) — never "Couldn't save" next to a saved row.
  test('a retry that goes through takes the row\'s error away', async () => {
    mockedService.update
      .mockRejectedValueOnce(new Error('Failed to update instrument'))
      .mockResolvedValueOnce({ ...jazzBass, model: 'Vintage' });
    renderPage();
    await openRow('Jazz Bass');
    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    await openRow('Telecaster');
    expect(await screen.findByText("Couldn't save the instrument.")).toBeInTheDocument();

    await openRow('Telecaster');
    await waitFor(() => expect(screen.queryByText("Couldn't save the instrument.")).not.toBeInTheDocument());
    expect(mockedService.update).toHaveBeenCalledTimes(2);
  });

  test('an empty name fixed and saved takes its error away', async () => {
    mockedService.update.mockResolvedValue({ ...jazzBass, name: 'J Bass' });
    renderPage();
    await openRow('Jazz Bass');
    const name = screen.getByDisplayValue('Jazz Bass');
    fireEvent.change(name, { target: { value: '' } });
    await openRow('Telecaster');
    expect(await screen.findByText("The name can't be empty.")).toBeInTheDocument();

    fireEvent.change(name, { target: { value: 'J Bass' } });
    await openRow('Telecaster');
    await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
    expect(screen.queryByText("The name can't be empty.")).not.toBeInTheDocument();
  });

  test('Edit on another row can not start a second save during a save', async () => {
    let finishSave: (value: Instrument) => void = () => {};
    mockedService.update.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    await openRow('Telecaster');
    await openRow('Telecaster');

    expect(mockedService.update).toHaveBeenCalledTimes(1);
    await act(async () => { finishSave({ ...jazzBass, model: 'Vintage' }); });
    await screen.findByDisplayValue('Standard');
  });

  test('Cancel discards the changes without saving', async () => {
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Player')).toBeInTheDocument();
    expect(mockedService.update).not.toHaveBeenCalled();
  });

  test('nothing is saved while typing', async () => {
    jest.useFakeTimers();
    try {
      renderPage();
      await act(async () => { await jest.advanceTimersByTimeAsync(0); });
      const row = screen.getByText('Jazz Bass').closest('tr') as HTMLElement;
      await act(async () => {
        fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
      });

      fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
      await act(async () => { await jest.advanceTimersByTimeAsync(5000); });

      expect(mockedService.update).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  test('a field cleared before moving rows stays cleared', async () => {
    mockedService.update.mockResolvedValue({ ...jazzBass, brand: '' });
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: '' } });
    await openRow('Telecaster');

    await waitFor(() => expect(screen.getByDisplayValue('Standard')).toBeInTheDocument());
    expect(mockedService.update).toHaveBeenCalledWith('i1', { name: 'Jazz Bass', type: 'Bass', brand: 'Fender', model: '' });
  });

  test('Add is disabled during a row save', async () => {
    let finishSave: (value: Instrument) => void = () => {};
    mockedService.update.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByPlaceholderText('Name (ex. 5 strings bass)'), { target: { value: 'Upright' } });
    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockedService.update).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await act(async () => { finishSave({ ...jazzBass, model: 'Vintage' }); });
  });

  test('Cancel clears the error of the row', async () => {
    renderPage();
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Jazz Bass'), { target: { value: '' } });
    await openRow('Telecaster');
    await screen.findByText("The name can't be empty.");
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText("The name can't be empty.")).not.toBeInTheDocument();
  });
});

describe('#43: leaving the page', () => {
  test('saves the open row', async () => {
    mockedService.update.mockResolvedValue({ ...jazzBass, model: 'Vintage' });
    renderPageWithLeaveLink(<MyInstrumentsPage />);
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    await leavePage();

    await waitFor(() => {
      expect(mockedService.update).toHaveBeenCalledWith('i1', { name: 'Jazz Bass', type: 'Bass', brand: 'Fender', model: 'Vintage' });
    });
  });

  test('sends no save when nothing changed', async () => {
    renderPageWithLeaveLink(<MyInstrumentsPage />);
    await openRow('Jazz Bass');

    await leavePage();

    expect(mockedService.update).not.toHaveBeenCalled();
  });

  test('with an empty name, saves the other fields and keeps the previous name', async () => {
    mockedService.update.mockResolvedValue({ ...jazzBass, brand: '' });
    renderPageWithLeaveLink(<MyInstrumentsPage />);
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Jazz Bass'), { target: { value: '' } });
    fireEvent.change(screen.getByDisplayValue('Fender'), { target: { value: '' } });
    await leavePage();

    await waitFor(() => {
      expect(mockedService.update).toHaveBeenCalledWith('i1', { name: undefined, type: 'Bass', brand: '', model: 'Player' });
    });
  });

  test('a failed save shows a global toast', async () => {
    mockedService.update.mockRejectedValue(new Error('Failed to update instrument'));
    renderPageWithLeaveLink(<MyInstrumentsPage />);
    await openRow('Jazz Bass');

    fireEvent.change(screen.getByDisplayValue('Player'), { target: { value: 'Vintage' } });
    await leavePage();

    expect(await screen.findByText("Couldn't save your instrument changes.")).toBeInTheDocument();
  });
});

test('#222: a failed load says so in the list, announced, without banner or empty state; Retry reloads', async () => {
  mockedService.getAll.mockRejectedValue(new Error('network'));
  renderPage();
  // The region is always mounted (empty at first): wait for its message, not for the region.
  await waitFor(() => expect(screen.getByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load your instruments."));
  expect(screen.queryByText('Failed to load instruments')).toBeNull(); // no banner for a load
  expect(screen.queryByText('No instruments saved yet.')).toBeNull(); // never pretends it's empty

  mockedService.getAll.mockRejectedValueOnce(new Error('again'));
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(mockedService.getAll).toHaveBeenCalledTimes(2));
  expect(await screen.findByText("Couldn't load your instruments.")).toBeInTheDocument(); // said again

  mockedService.getAll.mockResolvedValue([{ uid: 'i1', name: 'My Strat', type: 'Guitar' } as never]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('My Strat')).toBeInTheDocument();
  expect(screen.queryByText("Couldn't load your instruments.")).toBeNull();
});

// #378 / #352: the Add bar's failure shows under it; a delete's failure in its window.
describe('#378: where the errors show', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  test('a failed Add shows its error under the Add bar, not in a page banner', async () => {
    mockedService.create.mockRejectedValue(new Error('500'));
    renderPage();
    await screen.findByText('Jazz Bass');
    fireEvent.change(screen.getByPlaceholderText(/name/i), { target: { value: 'Ukulele' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    const error = (await screen.findByText("Couldn't add the instrument. Try again.")).closest('[role="alert"]');
    expect(error).not.toBeNull();
    expect(error!.previousElementSibling).toContainElement(screen.getByRole('button', { name: 'Add' }));
  });

  test('a failed Delete shows its error in the window, which stays open, and keeps the instrument', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockedService.remove.mockRejectedValueOnce(new Error('500'));
    renderPage();
    const row = (await screen.findByText('Jazz Bass')).closest('tr') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete instrument' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete the instrument.");
    expect(screen.getByRole('dialog', { name: 'Delete instrument' })).toBeInTheDocument();
    expect(screen.getByText('Jazz Bass')).toBeInTheDocument();
  });
});

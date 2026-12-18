import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ConfirmDialog } from '../components/ConfirmDialog';

test('renders title/message and triggers confirm/cancel', async () => {
  const onConfirm = jest.fn().mockResolvedValue(undefined);
  const onCancel = jest.fn();

  render(
    <ConfirmDialog
      isOpen
      title="Delete"
      message="Are you sure?"
      confirmText="Yes"
      cancelText="No"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );

  expect(screen.getByText('Delete')).toBeInTheDocument();
  expect(screen.getByText('Are you sure?')).toBeInTheDocument();

  await act(async () => { fireEvent.click(screen.getByText('Yes')); });
  expect(onConfirm).toHaveBeenCalled();

  // Once the action is done (a press while it runs is ignored, see below).
  fireEvent.click(screen.getByText('No'));
  expect(onCancel).toHaveBeenCalled();
});

test('clicking overlay or Escape triggers cancel', () => {
  const onCancel = jest.fn();
  render(
    <ConfirmDialog
      isOpen
      title="T"
      message="M"
      onConfirm={() => {}}
      onCancel={onCancel}
    />
  );

  // A real click on the backdrop: press, release and click all on the <dialog> itself.
  const backdrop = screen.getByRole('dialog');
  fireEvent.mouseDown(backdrop);
  fireEvent.mouseUp(backdrop);
  fireEvent.click(backdrop);
  expect(onCancel).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(onCancel).toHaveBeenCalledTimes(2);
});
// #203: rebuilt on the Dialog block — named by its title, focus starts on the safe choice, ✕.
test('the confirmation is named by its title, starts on Cancel, and has a ✕ that cancels', () => {
  const onCancel = jest.fn();
  render(
    <ConfirmDialog isOpen title="Delete 2 songs" message="Sure?" confirmText="Delete" onConfirm={() => {}} onCancel={onCancel} isDangerous />
  );
  const dialog = screen.getByRole('dialog', { name: 'Delete 2 songs' });
  expect(dialog).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test('closed: nothing rendered', () => {
  render(<ConfirmDialog isOpen={false} title="T" message="M" onConfirm={() => {}} onCancel={() => {}} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

// #352: the window is in the top layer, so an error written to the page behind it can't be seen.
describe('a confirm that fails', () => {
  const renderFailing = (onConfirm: () => Promise<void>, isOpen = true) => {
    const props = {
      title: 'Delete song', message: 'Are you sure?', confirmText: 'Delete', onConfirm,
      onCancel: jest.fn(), errorMessage: "Couldn't delete the song.",
    };
    const utils = render(<ConfirmDialog isOpen={isOpen} {...props} />);
    return { ...utils, onCancel: props.onCancel, rerenderOpen: (open: boolean) => utils.rerender(<ConfirmDialog isOpen={open} {...props} />) };
  };

  beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); });

  test('shows its error inside the window, as an alert, and the window stays open for a retry', async () => {
    const onConfirm = jest.fn().mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce(undefined);
    renderFailing(onConfirm);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent("Couldn't delete the song.");
    expect(screen.getByRole('dialog', { name: 'Delete song' })).toContainElement(error);

    // A retry clears the error while it runs, and a success leaves none.
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  test('a second press while the action runs does not fire it twice', async () => {
    let resolve!: () => void;
    const onConfirm = jest.fn(() => new Promise<void>(r => { resolve = r; }));
    renderFailing(onConfirm);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => { resolve(); });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  test('while the action runs, Cancel and Escape do nothing: a closed window would hide its failure', async () => {
    let reject!: (e: Error) => void;
    const onConfirm = jest.fn(() => new Promise<void>((_, r) => { reject = r; }));
    const { getByRole, onCancel } = renderFailing(onConfirm);
    fireEvent.click(getByRole('button', { name: 'Delete' }));
    fireEvent.click(getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(getByRole('dialog'), { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
    await act(async () => { reject(new Error('500')); });
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete the song.");
  });

  test('a window reopened after a failure starts without the old error', async () => {
    const { rerenderOpen } = renderFailing(jest.fn().mockRejectedValue(new Error('500')));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await screen.findByRole('alert');
    rerenderOpen(false);
    rerenderOpen(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

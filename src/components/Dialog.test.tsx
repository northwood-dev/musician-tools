import { useRef, useState } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Dialog } from './Dialog';

// #203: the Dialog block — one modal window for the whole app, on the native <dialog>.
function Demo({ withInitialFocus = false }: { withInitialFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Delete 2 songs"
        initialFocus={withInitialFocus ? keepRef : undefined}
      >
        <p>Inside text</p>
        <button type="button">Delete</button>
        <button type="button" ref={keepRef}>Keep</button>
      </Dialog>
    </>
  );
}

const open = () => {
  const opener = screen.getByRole('button', { name: 'Open' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};
const dialog = () => screen.queryByRole('dialog', { name: 'Delete 2 songs' });

test('closed: nothing shown; open: a window named by its title', () => {
  render(<Demo />);
  expect(dialog()).not.toBeInTheDocument();
  open();
  expect(dialog()).toBeInTheDocument();
  expect(within(dialog()!).getByRole('heading', { name: 'Delete 2 songs' })).toBeInTheDocument();
});

test('its ✕ Close closes it and gives focus back to the opener', () => {
  render(<Demo />);
  const opener = open();
  fireEvent.click(within(dialog()!).getByRole('button', { name: 'Close' }));
  expect(dialog()).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

test('Escape closes it, and the Escape is used up (page shortcuts ignore it)', () => {
  render(<Demo />);
  const opener = open();
  const escape = fireEvent.keyDown(dialog()!, { key: 'Escape' });
  expect(escape).toBe(false); // preventDefault
  expect(dialog()).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

test('a click on the backdrop closes it; a click inside does not', () => {
  render(<Demo />);
  open();
  fireEvent.click(screen.getByText('Inside text'));
  expect(dialog()).toBeInTheDocument();
  // The <dialog> itself is only reachable through its backdrop: a real click there is a
  // press, a release and a click, all on it.
  fireEvent.mouseDown(dialog()!);
  fireEvent.mouseUp(dialog()!);
  fireEvent.click(dialog()!);
  expect(dialog()).not.toBeInTheDocument();
});

test('on open, focus goes to the first control (the ✕), or to the one the caller chooses', () => {
  const { unmount } = render(<Demo />);
  open();
  expect(within(dialog()!).getByRole('button', { name: 'Close' })).toHaveFocus();
  unmount();

  render(<Demo withInitialFocus />);
  open();
  expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
});

// #203 review: a click event lands on the nearest element holding both the press and the
// release — selecting text inside and releasing over the backdrop must not close the window.
test('a press inside released on the backdrop (or the reverse) does not close it', () => {
  render(<Demo />);
  open();
  const inside = screen.getByText('Inside text');
  fireEvent.mouseDown(inside);
  fireEvent.click(dialog()!);
  expect(dialog()).toBeInTheDocument();

  fireEvent.mouseDown(dialog()!);
  fireEvent.mouseUp(inside);
  fireEvent.click(dialog()!);
  expect(dialog()).toBeInTheDocument();

  fireEvent.mouseDown(dialog()!);
  fireEvent.mouseUp(dialog()!);
  fireEvent.click(dialog()!);
  expect(dialog()).not.toBeInTheDocument(); // pressed AND released on the backdrop: closes
});

// #289 (found there) — a <dialog> is centred by the browser's own margin: auto, which Tailwind 4's
// preflight resets to 0 (every dialog sat in the top-left corner). The brick restores it.
test('the window is centred on the screen (its margin is auto again)', () => {
  render(<Demo />);
  open();
  expect(screen.getByRole('dialog', { name: 'Delete 2 songs' })).toHaveClass('m-auto');
});

// #360: while a request runs, the window can't be closed: ✕ disabled, Escape and the backdrop ignored.
test('closeDisabled: ✕ disabled, Escape and a backdrop click leave it open', () => {
  const onClose = jest.fn();
  render(<Dialog open onClose={onClose} title="Add 2 songs to playlists" closeDisabled><p>Body</p></Dialog>);
  const dialog = screen.getByRole('dialog', { name: 'Add 2 songs to playlists' });
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  fireEvent.mouseDown(dialog); fireEvent.mouseUp(dialog); fireEvent.click(dialog);
  expect(onClose).not.toHaveBeenCalled();
});

// #360: an Escape already used inside (a field's list closing) is not the window's.
test('an Escape already used inside leaves the window open', () => {
  const onClose = jest.fn();
  render(<Dialog open onClose={onClose} title="Pick"><input aria-label="Field" onKeyDown={e => { if (e.key === 'Escape') e.preventDefault(); }} /></Dialog>);
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Field' }), { key: 'Escape' });
  expect(onClose).not.toHaveBeenCalled();
});

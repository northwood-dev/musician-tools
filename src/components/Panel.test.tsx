import { useRef, useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Panel } from './Panel';
import { Select } from './Select';
import { chooseOption } from '../test/chooseOption';
import { pressOutside } from '../test/pressOutside';

// A panel opened on load, with or without its title row.
function Demo({ title, closeDisabled }: { title?: string; closeDisabled?: boolean }) {
  const [open, setOpen] = useState(true);
  const trigger = <button type="button">Open</button>;
  return title
    ? <Panel open={open} onOpenChange={setOpen} trigger={trigger} title={title} onClose={() => setOpen(false)} closeDisabled={closeDisabled}><p>Panel body</p></Panel>
    : <Panel open={open} onOpenChange={setOpen} trigger={trigger}><p>Panel body</p></Panel>;
}

test('the panel is the element its button points to', async () => {
  render(<Demo title="Select playlists" />);
  await screen.findByText('Panel body');
  const id = screen.getByRole('button', { name: 'Open' }).getAttribute('aria-controls');
  expect(document.getElementById(id!)).toHaveTextContent('Panel body');
});

test('its title row has a ✕ named "Close" that closes it', async () => {
  render(<Demo title="Select playlists" />);
  expect(await screen.findByText('Select playlists')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByText('Panel body')).toBeNull();
});

test('the ✕ can be disabled while a request runs', async () => {
  render(<Demo title="Add an instrument" closeDisabled />);
  expect(await screen.findByRole('button', { name: 'Close' })).toBeDisabled();
});

test('without a title there is no title row nor ✕', async () => {
  render(<Demo />);
  expect(await screen.findByText('Panel body')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
});

// #314 — the panel on Radix Popover: the brick owns the button (`trigger`) and the open state's
// behaviour (outside press, Escape, focus back), driven as a user drives it.
describe('on Radix Popover', () => {
  function PopoverDemo({ blocked = false, initialOpen = false }: { blocked?: boolean; initialOpen?: boolean }) {
    const [open, setOpen] = useState(initialOpen);
    const [instrument, setInstrument] = useState('');
    return (
      <>
        <p>Outside the panel</p>
        <Panel
          open={open}
          onOpenChange={setOpen}
          blocked={blocked}
          trigger={<button type="button">Set instrument</button>}
          title="Add an instrument"
          onClose={() => setOpen(false)}
        >
          <Select aria-label="Instrument to add" value={instrument} onValueChange={setInstrument} options={['Guitar', 'Bass']} placeholder="Choose an instrument" />
          <p>Panel body</p>
        </Panel>
      </>
    );
  }
  const trigger = () => screen.getByRole('button', { name: 'Set instrument' });
  const pressOutsidePanel = () => pressOutside(screen.getByText('Outside the panel'));

  test('its button opens and closes it, and says whether it is open', async () => {
    render(<PopoverDemo />);
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('Panel body')).toBeInTheDocument();
    fireEvent.click(trigger());
    expect(screen.queryByText('Panel body')).toBeNull();
  });

  // Its content is drawn at the end of the page: focus must move into it, or Tab would never reach
  // it. It lands on the panel itself, not on its first control, so a mouse user sees no focus ring
  // on the ✕; Tab then reaches the ✕ and the controls.
  test('opening moves focus onto the panel itself, not onto its ✕', async () => {
    render(<PopoverDemo />);
    fireEvent.click(trigger());
    const close = await screen.findByRole('button', { name: 'Close' });
    await waitFor(() => expect(document.activeElement).toBe(close.closest('[role="dialog"]')));
  });

  test('an outside press closes it', async () => {
    render(<PopoverDemo initialOpen />);
    await screen.findByText('Panel body');
    await pressOutsidePanel();
    expect(screen.queryByText('Panel body')).toBeNull();
  });

  test('Escape closes it and gives focus back to its button', async () => {
    render(<PopoverDemo />);
    fireEvent.click(trigger());
    await screen.findByText('Panel body');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByText('Panel body')).toBeNull();
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  test('picking in a menu inside keeps it open', async () => {
    render(<PopoverDemo initialOpen />);
    await chooseOption(await screen.findByRole('combobox', { name: 'Instrument to add' }), 'Bass');
    expect(screen.getByText('Panel body')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Instrument to add' })).toHaveTextContent('Bass');
  });

  test('Escape in an open menu inside closes only the menu', async () => {
    render(<PopoverDemo initialOpen />);
    fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Instrument to add' }), { key: 'Enter' });
    fireEvent.keyDown(await screen.findByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByText('Panel body')).toBeInTheDocument();
  });

  test('while a request runs (blocked), nothing but the request closes it', async () => {
    render(<PopoverDemo initialOpen blocked />);
    await screen.findByText('Panel body');
    await pressOutsidePanel();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByText('Panel body')).toBeInTheDocument();
  });

  test('it is a disclosure, not a menu (#145)', async () => {
    render(<PopoverDemo initialOpen />);
    await screen.findByText('Panel body');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('menuitem')).toBeNull();
  });

  // #149: its button is a disclosure button (aria-expanded + aria-controls), with no
  // aria-haspopup, which Radix's trigger would add ("dialog").
  test('its button announces no popup, only whether it is expanded (#149)', async () => {
    render(<PopoverDemo initialOpen />);
    await screen.findByText('Panel body');
    expect(trigger()).not.toHaveAttribute('aria-haspopup');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
  });
});

// #362: a panel opened from the selection bar's Actions menu opens at another element (the
// Actions button), its own button not shown. Focus goes back to that element as it would to the
// button: after Escape, not after a press outside (the press placed the focus where it wanted).
describe('anchored to another element (#362)', () => {
  function AnchoredDemo() {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={anchor} type="button" onClick={() => setOpen(true)}>Actions</button>
        <input aria-label="Search" />
        <Panel open={open} onOpenChange={setOpen} anchor={anchor} trigger={<button type="button">Set instrument</button>}>
          <p>Panel body</p>
        </Panel>
      </>
    );
  }

  test('its own button is not shown', () => {
    render(<AnchoredDemo />);
    expect(screen.queryByRole('button', { name: 'Set instrument' })).toBeNull();
  });

  test('Escape closes it and gives focus to the anchor', async () => {
    render(<AnchoredDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    await screen.findByText('Panel body');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByText('Panel body')).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus());
  });

  test('a press outside closes it and leaves focus alone', async () => {
    render(<AnchoredDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    await screen.findByText('Panel body');
    const search = screen.getByRole('textbox', { name: 'Search' });
    await pressOutside(search);
    search.focus();
    await waitFor(() => expect(screen.queryByText('Panel body')).toBeNull());
    expect(search).toHaveFocus();
  });
});

// #360: Escape closes the innermost first — in a field whose list is open, the list, not the panel.
test('Escape in a combobox with its list open leaves the panel open; list closed, it closes it', async () => {
  function WithField({ expanded }: { expanded: boolean }) {
    const [open, setOpen] = useState(true);
    return (
      <Panel open={open} onOpenChange={setOpen} trigger={<button type="button">Open</button>}>
        <input role="combobox" aria-label="Playlists" aria-expanded={expanded} aria-controls="list" />
      </Panel>
    );
  }
  const { unmount } = render(<WithField expanded />);
  fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Playlists' }), { key: 'Escape' });
  expect(screen.getByRole('combobox', { name: 'Playlists' })).toBeInTheDocument();
  unmount();

  render(<WithField expanded={false} />);
  fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Playlists' }), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Playlists' })).toBeNull());
});

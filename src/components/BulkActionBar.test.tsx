import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BulkActionBar } from './BulkActionBar';

// StrictMode by default for new component tests (lesson from epics 18/19).
const renderBar = (ui: React.ReactElement) => {
  const result = render(<StrictMode>{ui}</StrictMode>);
  // the same tree on a rerender: a bare one would remount the bar (and measure it afresh)
  return { ...result, rerender: (next: React.ReactElement) => result.rerender(<StrictMode>{next}</StrictMode>) };
};

const noop = () => {};

test('renders nothing when the selection is empty (the guard lives here, not in the pages)', () => {
  const { container } = renderBar(
    <BulkActionBar count={0} noun="song" onClear={noop} destructive={{ label: 'Delete selected', onSelect: noop }} />
  );
  expect(container).toBeEmptyDOMElement();
  expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
});

test('a bare noun takes an "s" past one (#353: the Songlist says "1 song" / "2 songs")', () => {
  const { unmount } = renderBar(<BulkActionBar count={1} noun="song" onClear={noop} />);
  expect(screen.getByText('1 song selected')).toBeInTheDocument();
  unmount();
  renderBar(<BulkActionBar count={2} noun="song" onClear={noop} />);
  expect(screen.getByText('2 songs selected')).toBeInTheDocument();
});

test('nounPlural switches on count (the Catalog says "1 entry" / "2 entries")', () => {
  const { unmount } = renderBar(<BulkActionBar count={1} noun="entry" nounPlural="entries" onClear={noop} />);
  expect(screen.getByText('1 entry selected')).toBeInTheDocument();
  unmount();
  renderBar(<BulkActionBar count={2} noun="entry" nounPlural="entries" onClear={noop} />);
  expect(screen.getByText('2 entries selected')).toBeInTheDocument();
});

// #351: the bar by roles — one line stuck at the bottom, an Actions menu for the destructive action.
describe('the bar by roles (#351)', () => {
  // A secondary action as the pages give it: its button, or only its panel at an anchor.
  const action = (label: string, onSelect = noop) => ({
    key: label,
    label,
    onSelect,
    open: false,
    render: (anchor?: unknown) => (anchor ? <p>{label} panel</p> : <button type="button" className="btn-secondary">{label}</button>),
  });

  test('the count, a ✕ that clears the selection, and the actions', () => {
    const onClear = jest.fn();
    renderBar(
      <BulkActionBar
        count={2}
        noun="song"
        onClear={onClear}
        primary={<button type="button" className="btn-primary">Mark as played on Guitar</button>}
        secondary={[action('Set instrument')]}
      />,
    );
    expect(screen.getByText('2 songs selected')).toHaveClass('whitespace-nowrap');
    expect(screen.getByRole('button', { name: 'Mark as played on Guitar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set instrument' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  test('the destructive action is never a button: it is the Actions menu\'s item, in red', async () => {
    const onDelete = jest.fn();
    renderBar(<BulkActionBar count={2} noun="song" onClear={noop} destructive={{ label: 'Delete selected', onSelect: onDelete }} />);
    expect(screen.queryByRole('button', { name: 'Delete selected' })).toBeNull();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
    const item = await screen.findByRole('menuitem', { name: 'Delete selected' });
    expect(item).toHaveClass('text-danger');
    fireEvent.click(item);
    expect(onDelete).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  test('Escape closes the menu and puts focus back on Actions', async () => {
    renderBar(<BulkActionBar count={1} noun="song" onClear={noop} destructive={{ label: 'Delete selected', onSelect: noop }} />);
    const actions = screen.getByRole('button', { name: 'Actions' });
    fireEvent.keyDown(actions, { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(actions).toHaveFocus();
  });

  test('a blocked destructive action (a request running) cannot be chosen', async () => {
    const onDelete = jest.fn();
    renderBar(<BulkActionBar count={1} noun="song" onClear={noop} destructive={{ label: 'Delete selected', onSelect: onDelete, disabled: true }} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
    const item = await screen.findByRole('menuitem', { name: 'Delete selected' });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(item);
    expect(onDelete).not.toHaveBeenCalled();
  });

  test('no primary: no blue button; no destructive action: no Actions button', () => {
    const { container } = renderBar(
      <BulkActionBar count={1} noun="song" onClear={noop} secondary={[action('Set instrument')]} />,
    );
    expect(container.querySelector('.btn-primary')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
  });

  test('stuck at the bottom of the list, and nothing at all when nothing is selected', () => {
    const { container, unmount } = renderBar(<BulkActionBar count={1} noun="song" onClear={noop} />);
    expect(container.firstElementChild).toHaveClass('sticky', 'bottom-between-sm', 'z-30');
    unmount();
    const empty = renderBar(<BulkActionBar count={0} noun="song" onClear={noop} />);
    expect(empty.container).toBeEmptyDOMElement();
  });

  // #380: on a phone the copies' line is wider than the page; invisible, it still widened it
  // (sideways scroll). jsdom lays nothing out, so the structure is locked: the copies sit in a
  // box that clips them, out of the flow. Seen in Chrome at 390 px: scrollWidth 509 → 371.
  test('the measured copies sit in a clipping box, so they never widen the page', () => {
    const { container } = renderBar(
      <BulkActionBar count={2} noun="song" onClear={noop} secondary={[action('Set instrument')]} />,
    );
    const clip = container.querySelector('[inert]');
    expect(clip).toHaveClass('absolute', 'inset-0', 'overflow-hidden', 'invisible');
    expect(clip).toHaveAttribute('aria-hidden');
    expect(clip!.querySelector('.btn-secondary')).toHaveTextContent('Set instrument');
  });

  // #362, priority+: jsdom lays nothing out, so sizes are given — the actions' area 250 px, every
  // button 100 px (the copies measured), no gap. Two secondaries and Actions need 300: the last
  // secondary leaves for the menu.
  describe('what does not fit goes into the Actions menu (#362)', () => {
    const realRect = HTMLElement.prototype.getBoundingClientRect;
    beforeEach(() => {
      HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
        const width = this.classList.contains('flex-1') ? 250 : this.tagName === 'BUTTON' ? 100 : 0;
        return { width, height: 0 } as DOMRect;
      };
    });
    afterEach(() => { HTMLElement.prototype.getBoundingClientRect = realRect; });

    test('the least important leaves first; its item opens its panel', async () => {
      const openInstrument = jest.fn();
      renderBar(
        <BulkActionBar
          count={2}
          noun="song"
          onClear={noop}
          secondary={[action('Add to playlist'), action('Set instrument', openInstrument)]}
          destructive={{ label: 'Delete selected', onSelect: noop }}
        />,
      );
      expect(screen.getByRole('button', { name: 'Add to playlist' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Set instrument' })).toBeNull();
      // its panel stays mounted, opening at the Actions button
      expect(screen.getByText('Set instrument panel')).toBeInTheDocument();

      fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
      const items = await screen.findAllByRole('menuitem');
      // moved actions first, the destructive one last, after a separator
      expect(items.map(item => item.textContent)).toEqual(['Set instrument', 'Delete selected']);
      expect(screen.getByRole('separator')).toBeInTheDocument();
      fireEvent.click(items[0]);
      expect(openInstrument).toHaveBeenCalledTimes(1);
    });

    test('without a destructive action, Actions only shows for what left', () => {
      renderBar(<BulkActionBar count={2} noun="song" onClear={noop} secondary={[action('Add to playlist'), action('Set instrument')]} />);
      // 100 + 100 = 200 fits in 250 without Actions
      expect(screen.getByRole('button', { name: 'Set instrument' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
    });
  });

  // #351, Q21: a narrow bar (a phone: below 32rem) keeps the count short and moves the ✕ into
  // the menu, first, so "Played on Guitar" and ⋯ fit. The bar's row is 400 px here, the wide
  // width 32rem (512 px: the token, which jsdom doesn't load).
  describe('a narrow bar (#351)', () => {
    const realRect = HTMLElement.prototype.getBoundingClientRect;
    beforeEach(() => {
      document.documentElement.style.setProperty('--container-bar-wide', '32rem');
      HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
        const width = this.classList.contains('relative') ? 400 : this.classList.contains('flex-1') ? 250 : this.tagName === 'BUTTON' ? 100 : 0;
        return { width, height: 0 } as DOMRect;
      };
    });
    afterEach(() => {
      HTMLElement.prototype.getBoundingClientRect = realRect;
      document.documentElement.style.removeProperty('--container-bar-wide');
    });

    test('"2 selected", and Clear selection is the menu\'s first item', async () => {
      const onClear = jest.fn();
      renderBar(<BulkActionBar count={2} noun="song" onClear={onClear} destructive={{ label: 'Delete selected', onSelect: noop }} />);
      expect(screen.getByText('2 selected')).toBeInTheDocument();
      expect(screen.queryByText('2 songs selected')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Clear selection' })).toBeNull();

      fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
      const items = await screen.findAllByRole('menuitem');
      expect(items.map(item => item.textContent)).toEqual(['Clear selection', 'Delete selected']);
      fireEvent.click(items[0]);
      expect(onClear).toHaveBeenCalledTimes(1);
    });

    test('Actions shows even without a destructive action: it holds Clear selection', () => {
      renderBar(<BulkActionBar count={1} noun="song" onClear={noop} />);
      expect(screen.getByRole('button', { name: 'Actions' })).toBeInTheDocument();
    });

    test('while a request runs (busy), Clear selection cannot be chosen', async () => {
      const onClear = jest.fn();
      renderBar(<BulkActionBar count={2} noun="song" onClear={onClear} busy />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
      const item = await screen.findByRole('menuitem', { name: 'Clear selection' });
      expect(item).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(item);
      expect(onClear).not.toHaveBeenCalled();
    });

    test('Actions is a bare ⋯, an icon round still named "Actions"', () => {
      renderBar(<BulkActionBar count={1} noun="song" onClear={noop} />);
      const actions = screen.getByRole('button', { name: 'Actions' });
      expect(actions).toHaveClass('rounded-full', 'h-9', 'w-9');
      expect(actions).not.toHaveTextContent('Actions');
    });
  });

  test('while a request runs (busy), the ✕ cannot clear the selection', () => {
    renderBar(<BulkActionBar count={2} noun="song" onClear={noop} busy />);
    expect(screen.getByRole('button', { name: 'Clear selection' })).toBeDisabled();
  });

  // Review of #362: the layout follows what is there, and holds while a panel is open.
  describe('measuring (#362)', () => {
    const realRect = HTMLElement.prototype.getBoundingClientRect;
    // the actions' area 350 px, every button 100 px, the primary (its wrapper) 100 px, no gap
    beforeEach(() => {
      HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
        const width = this.classList.contains('flex-1') ? 350
          : this.tagName === 'BUTTON' || this.classList.contains('inline-flex') ? 100 : 0;
        return { width, height: 0 } as DOMRect;
      };
    });
    afterEach(() => { HTMLElement.prototype.getBoundingClientRect = realRect; });
    const primary = <button type="button" className="btn-primary">Mark as played on Guitar</button>;
    const destructive = { label: 'Delete selected', onSelect: noop };

    test('a primary that comes later (an instrument filter chosen) is measured', () => {
      const secondary = [action('Add to playlist'), action('Set instrument')];
      const { rerender } = renderBar(<BulkActionBar count={2} noun="song" onClear={noop} secondary={secondary} destructive={destructive} />);
      // 100 + 100 + Actions 100 = 300: all fit
      expect(screen.getByRole('button', { name: 'Set instrument' })).toBeInTheDocument();
      rerender(<BulkActionBar count={2} noun="song" onClear={noop} secondary={secondary} destructive={destructive} primary={primary} />);
      // + the primary 100 = 400 > 350: Set instrument leaves
      expect(screen.queryByRole('button', { name: 'Set instrument' })).toBeNull();
    });

    test('a panel open holds the layout; once closed, the bar follows the room again', () => {
      const bar = (open: boolean) => (
        <BulkActionBar
          count={2}
          noun="song"
          onClear={noop}
          primary={primary}
          destructive={destructive}
          secondary={[action('Add to playlist'), { ...action('Set instrument'), open }]}
        />
      );
      const { rerender } = renderBar(bar(true));
      // held: everything still shows as on the first render, though 400 > 350
      expect(screen.getByRole('button', { name: 'Set instrument' })).toBeInTheDocument();
      rerender(bar(false));
      expect(screen.queryByRole('button', { name: 'Set instrument' })).toBeNull();
    });
  });
});

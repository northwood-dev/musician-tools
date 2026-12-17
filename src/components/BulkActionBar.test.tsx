import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BulkActionBar } from './BulkActionBar';

// StrictMode by default for new component tests (lesson from epics 18/19).
const renderBar = (ui: React.ReactElement) => render(<StrictMode>{ui}</StrictMode>);

test('renders nothing when the selection is empty (the guard lives here, not in the pages)', () => {
  const { container } = renderBar(
    <BulkActionBar count={0} noun="song"><button>Delete selected</button></BulkActionBar>
  );
  expect(container).toBeEmptyDOMElement();
  expect(screen.queryByRole('button', { name: 'Delete selected' })).toBeNull();
});

test('renders the count label and the actions passed as children', () => {
  renderBar(
    <BulkActionBar count={3} noun="song">
      <button>Add to playlist</button>
      <button>Delete selected</button>
    </BulkActionBar>
  );
  expect(screen.getByText('3 songs selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add to playlist' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete selected' })).toBeInTheDocument();
});

test('a bare noun takes an "s" past one (#353: the Songlist says "1 song" / "2 songs")', () => {
  const { unmount } = renderBar(<BulkActionBar count={1} noun="song"><span>x</span></BulkActionBar>);
  expect(screen.getByText('1 song selected')).toBeInTheDocument();
  unmount();
  renderBar(<BulkActionBar count={2} noun="song"><span>x</span></BulkActionBar>);
  expect(screen.getByText('2 songs selected')).toBeInTheDocument();
});

test('nounPlural switches on count (the Catalog says "1 entry" / "2 entries")', () => {
  const { unmount } = renderBar(
    <BulkActionBar count={1} noun="entry" nounPlural="entries"><span>x</span></BulkActionBar>
  );
  expect(screen.getByText('1 entry selected')).toBeInTheDocument();
  unmount();
  renderBar(<BulkActionBar count={2} noun="entry" nounPlural="entries"><span>x</span></BulkActionBar>);
  expect(screen.getByText('2 entries selected')).toBeInTheDocument();
});

test('applies the shared Songlist shell, and appends an optional className without dropping it', () => {
  const { container, unmount } = renderBar(<BulkActionBar count={1} noun="entry"><span>x</span></BulkActionBar>);
  const bar = container.firstChild as HTMLElement;
  expect(bar).toHaveClass('bg-surface-raised', 'p-inside-lg', 'relative', 'z-30');
  unmount();

  const withExtra = renderBar(
    <BulkActionBar count={1} noun="entry" className="mt-between-lg"><span>x</span></BulkActionBar>
  );
  const bar2 = withExtra.container.firstChild as HTMLElement;
  expect(bar2).toHaveClass('bg-surface-raised', 'p-inside-lg', 'relative', 'z-30', 'mt-between-lg');
});

// #351: the bar by roles — one line stuck at the bottom, an Actions menu for the destructive action.
describe('the bar by roles (#351)', () => {
  const noop = () => {};
  // A secondary action as the pages give it: its button, or only its panel at an anchor.
  const action = (label: string, onSelect = noop) => ({
    key: label,
    label,
    onSelect,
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
    expect(container.firstElementChild).toHaveClass('sticky', 'bottom-between-sm');
    unmount();
    const empty = renderBar(<BulkActionBar count={0} noun="song" onClear={noop} />);
    expect(empty.container).toBeEmptyDOMElement();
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
  // the menu, first, so "Played on Guitar" and ⋯ fit. The bar's row is 400 px here.
  describe('a narrow bar (#351)', () => {
    const realRect = HTMLElement.prototype.getBoundingClientRect;
    beforeEach(() => {
      HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
        const width = this.classList.contains('relative') ? 400 : this.classList.contains('flex-1') ? 250 : this.tagName === 'BUTTON' ? 100 : 0;
        return { width, height: 0 } as DOMRect;
      };
    });
    afterEach(() => { HTMLElement.prototype.getBoundingClientRect = realRect; });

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
  });
});

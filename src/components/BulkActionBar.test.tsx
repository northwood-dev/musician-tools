import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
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

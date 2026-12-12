import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Disclosure } from './Disclosure';

function Demo({ initial = false, aside, lead }: { initial?: boolean; aside?: React.ReactNode; lead?: React.ReactNode }) {
  const [open, setOpen] = useState(initial);
  return (
    <Disclosure title="Genre filters" open={open} onToggle={() => setOpen(o => !o)} aside={aside} lead={lead}>
      <p>Body content</p>
    </Disclosure>
  );
}

test('the header is a button named by its title, collapsed by default here', () => {
  render(<Demo />);
  const header = screen.getByRole('button', { name: 'Genre filters' });
  expect(header).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Body content')).not.toBeInTheDocument();
});

test('toggling the header shows the body, linked by aria-controls, and hides it again', () => {
  render(<Demo />);
  const header = screen.getByRole('button', { name: 'Genre filters' });
  fireEvent.click(header);
  expect(header).toHaveAttribute('aria-expanded', 'true');
  const body = screen.getByText('Body content').parentElement!;
  expect(header).toHaveAttribute('aria-controls', body.id);
  fireEvent.click(header);
  expect(header).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Body content')).not.toBeInTheDocument();
});

// #289 — the arrow is a drawn triangle, centred on the row: the ▸ glyph sat low in its line box,
// which showed once the arrow moved next to the title.
test('the arrow toggles too, is a drawn triangle (not a glyph), and is hidden from assistive tech', () => {
  const { container } = render(<Demo />);
  const arrow = container.querySelector('[aria-hidden="true"]')!;
  expect(arrow.tagName.toLowerCase()).toBe('svg');
  expect(arrow).toHaveTextContent('');
  fireEvent.click(arrow);
  expect(screen.getByRole('button', { name: 'Genre filters' })).toHaveAttribute('aria-expanded', 'true');
});

test('content on the right is rendered and stays outside the header button', () => {
  render(<Demo initial aside={<button type="button">Mark as played</button>} />);
  expect(screen.getByRole('button', { name: 'Mark as played' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Genre filters' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Body content')).toBeInTheDocument();
});

// #185: a drag handle sits on the LEFT of the title (northwood's request), outside the header button.
test('content on the left comes before the title and stays outside the header button', () => {
  render(<Demo lead={<button type="button">Move Genre filters</button>} />);
  const handle = screen.getByRole('button', { name: 'Move Genre filters' });
  const header = screen.getByRole('button', { name: 'Genre filters' });
  expect(header).not.toContainElement(handle);
  expect(handle.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

// #325 (#289) — the arrow sits on the left, before the title (a lead control, the sidebar's drag
// handle, stays first); the row's own controls (aside) stay on the right.
test('the arrow comes before the title, the aside controls after it', () => {
  const { container } = render(<Demo lead={<span>handle</span>} aside={<button type="button">Remove</button>} />);
  const header = screen.getByRole('button', { name: 'Genre filters' });
  const arrow = container.querySelector('svg[aria-hidden="true"]')!;
  const handle = screen.getByText('handle');
  const remove = screen.getByRole('button', { name: 'Remove' });
  const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(follows(handle, arrow)).toBe(true);
  expect(follows(arrow, header)).toBe(true);
  expect(follows(header, remove)).toBe(true);
});

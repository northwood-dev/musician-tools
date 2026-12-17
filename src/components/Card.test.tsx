import { render, screen } from '@testing-library/react';
import { Card } from './Card';

// #271 — the card brick: a raised surface with the card edge, radius and shadow from the
// tokens, and one of four paddings. It replaces the hand-rolled card recipes, including
// `card-base glass-effect`, whose opaque card background always won over the glass.

test('renders its content in a div by default, or in the element asked for', () => {
  const { rerender } = render(<Card>Songs</Card>);
  expect(screen.getByText('Songs').tagName).toBe('DIV');
  rerender(<Card as="section" aria-label="Filters">Songs</Card>);
  expect(screen.getByRole('region', { name: 'Filters' })).toHaveTextContent('Songs');
});

test('passes HTML attributes through (id, aria, data)', () => {
  render(<Card id="topics" data-testid="card" aria-busy="true">x</Card>);
  const card = screen.getByTestId('card');
  expect(card).toHaveAttribute('id', 'topics');
  expect(card).toHaveAttribute('aria-busy', 'true');
});

test('is a raised surface with the card edge, md padding by default', () => {
  render(<Card data-testid="card">x</Card>);
  expect(screen.getByTestId('card')).toHaveClass('bg-surface-raised', 'border-border-subtle', 'shadow-raised', 'rounded-lg', 'p-inside-lg');
});

test.each([
  ['none', []],
  ['sm', ['py-inside-sm', 'px-inside-md']],
  ['md', ['p-inside-lg']],
  ['lg', ['p-inside-xl']],
] as const)('padding %s', (padding, classes) => {
  render(<Card padding={padding} data-testid="card">x</Card>);
  const card = screen.getByTestId('card');
  for (const c of classes) expect(card).toHaveClass(c);
  if (padding === 'none') expect(card.className).not.toMatch(/\bp-inside/);
});

test('is a container for container queries', () => {
  render(<Card data-testid="card">x</Card>);
  expect(screen.getByTestId('card')).toHaveClass('@container');
});

test('a caller class wins over the brick on the same property', () => {
  render(<Card padding="lg" className="p-inside-md relative" data-testid="card">x</Card>);
  const card = screen.getByTestId('card');
  expect(card).toHaveClass('p-inside-md', 'relative');
  expect(card).not.toHaveClass('p-inside-xl');
});

// #283 — a card inside a card (the Songlist sidebar's filter modules) sits one step above its
// parent: in dark a lighter shade, in light the same white lifted by a clear edge and a small
// shadow (elevation reads by lightness in dark, by shadow in light).
test('the nested tone: its own surface, a clear edge and a small shadow', () => {
  render(<Card tone="nested" data-testid="card">x</Card>);
  const card = screen.getByTestId('card');
  expect(card).toHaveClass('bg-surface-nested', 'border-border-rest', 'shadow-rest');
  expect(card).not.toHaveClass('bg-surface-raised', 'shadow-raised', 'border-border-subtle');
});

test('the raised tone is the default', () => {
  render(<Card data-testid="card">x</Card>);
  expect(screen.getByTestId('card')).toHaveClass('bg-surface-raised', 'shadow-raised', 'border-border-subtle');
});

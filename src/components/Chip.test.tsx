import { render, screen, fireEvent } from '@testing-library/react';
import { Chip, RemovableChip, ToggleChip, Tag } from './Chip';
import { pastelFor } from '../utils/pastel';

test('a removable chip is named "Remove {label}" and removes on click; the ✕ is decorative', () => {
  const onRemove = jest.fn();
  render(<RemovableChip label="Rock" onRemove={onRemove} />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove Rock' }));
  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: /✕/ })).toBeNull();
});

test('a removable chip can carry its own name and title', () => {
  render(<RemovableChip label="Jazz" onRemove={() => {}} ariaLabel="Jazz, being removed — click to keep" title="Jazz" />);
  expect(screen.getByRole('button', { name: 'Jazz, being removed — click to keep' })).toHaveAttribute('title', 'Jazz');
});

test('a removable chip can be disabled', () => {
  render(<RemovableChip label="Rock" onRemove={() => {}} disabled />);
  expect(screen.getByRole('button', { name: 'Remove Rock' })).toBeDisabled();
});

test('a toggle chip says whether it is on', () => {
  const onToggle = jest.fn();
  const { rerender } = render(<ToggleChip pressed={false} onToggle={onToggle}>Reggae</ToggleChip>);
  const chip = screen.getByRole('button', { name: 'Reggae' });
  expect(chip).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(chip);
  expect(onToggle).toHaveBeenCalledTimes(1);
  rerender(<ToggleChip pressed onToggle={onToggle}>Reggae</ToggleChip>);
  expect(screen.getByRole('button', { name: 'Reggae' })).toHaveAttribute('aria-pressed', 'true');
});

test('a static chip and a tag are plain text, not buttons', () => {
  render(<><Chip>YouTube</Chip><Tag>Draft</Tag></>);
  expect(screen.getByText('YouTube')).toBeInTheDocument();
  expect(screen.getByText('Draft')).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});

// #284 — phase B: an active FILTER chip is pastel, the colour chosen from its value (a stable
// hash into four pastels), so the same filter always has the same colour. Chips that are not
// filters (a song's genres, an instrument's techniques) keep the accent.
describe('pastel filter chips', () => {
  const PASTELS = ['bg-pastel-rose', 'bg-pastel-yellow', 'bg-pastel-green', 'bg-pastel-blue'];
  const pastelOf = (el: HTMLElement) => PASTELS.filter(c => el.classList.contains(c));

  test('an active filter chip is pastel with dark text; inactive, it stays neutral', () => {
    const { rerender } = render(<ToggleChip pressed pastel="Rock" onToggle={() => {}}>Rock</ToggleChip>);
    const chip = screen.getByRole('button', { name: 'Rock' });
    expect(pastelOf(chip)).toHaveLength(1);
    expect(chip).toHaveClass('text-text-on-pastel');
    expect(chip).not.toHaveClass('bg-accent');
    rerender(<ToggleChip pressed={false} pastel="Rock" onToggle={() => {}}>Rock</ToggleChip>);
    expect(pastelOf(screen.getByRole('button', { name: 'Rock' }))).toEqual([]);
  });

  test('the same value always gets the same pastel, and the values spread over the four', () => {
    const colour = (value: string) => {
      const { unmount } = render(<ToggleChip pressed pastel={value} onToggle={() => {}}>{value}</ToggleChip>);
      const c = pastelOf(screen.getByRole('button', { name: value }))[0];
      unmount();
      return c;
    };
    expect(colour('Jazz')).toBe(colour('Jazz'));
    const seen = new Set(['Alternative', 'Blues', 'Classical', 'Country', 'Disco', 'Electronic', 'Folk', 'Funk', 'Jazz', 'Metal', 'Pop', 'Rock'].map(colour));
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  test('a removable filter chip is pastel too', () => {
    render(<RemovableChip label="Guitar" pastel="Guitar" onRemove={() => {}} />);
    expect(pastelOf(screen.getByRole('button', { name: 'Remove Guitar' }))).toHaveLength(1);
  });

  test('without pastel (not a filter), the chip keeps the accent', () => {
    render(<RemovableChip label="Rock" onRemove={() => {}} />);
    expect(screen.getByRole('button', { name: 'Remove Rock' })).toHaveClass('bg-accent');
  });
});

// The everyday filters of one Catalog search must not all share a colour (a weak hash put
// Rock, A, Minor and 4/4 all in yellow).
test('a typical set of active filters spreads over several pastels', () => {
  const colours = new Set(['Rock', 'A', 'Minor', '4/4'].map(v => pastelFor(v)));
  expect(colours.size).toBeGreaterThanOrEqual(3);
});

import { fireEvent, render, screen } from '@testing-library/react';
import { AddSelectedButton } from './AddSelectedButton';

// #363: wide "Add selected to my songlist", narrow "Add selected" (CSS, @bar-wide:); its name whole.
test('its name stays whole, with a short text for a narrow bar', () => {
  const onClick = jest.fn();
  render(<AddSelectedButton onClick={onClick} disabled={false} />);
  const button = screen.getByRole('button', { name: 'Add selected to my songlist' });
  expect(screen.getByText('Add selected')).toHaveClass('@bar-wide:hidden');
  expect(screen.getByText('Add selected to my songlist')).toHaveClass('hidden', '@bar-wide:inline');
  expect(button).toHaveClass('btn-primary', 'whitespace-nowrap');
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledTimes(1);
});

test('blocked while a batch runs', () => {
  render(<AddSelectedButton onClick={() => {}} disabled />);
  expect(screen.getByRole('button', { name: 'Add selected to my songlist' })).toBeDisabled();
});

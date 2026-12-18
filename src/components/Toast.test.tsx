import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { Toast } from './Toast';

const renderToast = (message: string | null) =>
  render(<StrictMode><Toast message={message} /></StrictMode>);

test('the live region is mounted even with no message, so an announcement is never missed', () => {
  renderToast(null);
  // Present but silent: the region exists, the visible bubble does not.
  expect(screen.getByRole('status', { name: 'Notification' })).toBeEmptyDOMElement();
});

test('an empty string shows no bubble', () => {
  renderToast('');
  expect(screen.getByRole('status', { name: 'Notification' })).toBeEmptyDOMElement();
});

test('a message is rendered AND announced', () => {
  renderToast('2 entries deleted');
  const region = screen.getByRole('status', { name: 'Notification' });
  expect(region).toHaveAttribute('aria-live', 'polite');
  expect(region).toHaveTextContent('2 entries deleted');
});

// This story exists to unify these exact classes across four screens — lock them, so a
// future edit to one surface cannot silently re-fork the toast.
test('the bubble carries the shared bottom-centre styling', () => {
  renderToast('Saved');
  const bubble = screen.getByText('Saved');
  expect(bubble).toHaveClass(
    'fixed', 'bottom-above-sticky', 'left-1/2', '-translate-x-1/2',
    'bg-inverse', 'text-text-on-inverse', 'text-sm', 'px-inside-lg', 'py-inside-sm', 'rounded-lg', 'shadow-overlay', 'z-50'
  );
});

// #352: a failed action is red, has a ✕, and is announced at once.
describe('error toast', () => {
  test('no error, no alert', () => {
    render(<Toast message={null} tone="error" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('an error is an alert with a ✕, and the status region stays silent', () => {
    const onDismiss = jest.fn();
    render(<Toast message="Couldn't delete the song." tone="error" onDismiss={onDismiss} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't delete the song.");
    expect(screen.getByRole('status', { name: 'Notification' })).toBeEmptyDOMElement();
    screen.getByRole('button', { name: 'Dismiss' }).click();
    expect(onDismiss).toHaveBeenCalled();
  });

  test('the error bubble is opaque, sits above the sticky bar, and spans the page on a phone', () => {
    render(<Toast message="Couldn't save." tone="error" />);
    const shell = screen.getByRole('alert').parentElement;
    expect(shell).toHaveClass('fixed', 'bottom-above-sticky', 'inset-x-gutter', 'bg-surface-raised', 'z-50');
  });
});

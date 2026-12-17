import { act, fireEvent, render, screen } from '@testing-library/react';
import { MarkSelectedPlayedButton } from './MarkSelectedPlayedButton';
import * as celebration from '../utils/celebratePlayed';

// #364: the Songlist bar's blue button, out of SongsList.
afterEach(() => jest.restoreAllMocks());

test('its name stays whole, with "Played on Guitar" for a narrow bar (#362)', () => {
  render(<MarkSelectedPlayedButton instrument="Guitar" onMark={async () => true} disabled={false} />);
  const button = screen.getByRole('button', { name: 'Mark as played on Guitar' });
  expect(screen.getByText('Played on Guitar')).toHaveClass('@bar-wide:hidden');
  expect(screen.getByText('Mark as played on Guitar')).toHaveClass('hidden', '@bar-wide:inline');
  expect(button).toHaveClass('btn-primary', 'whitespace-nowrap');
});

test('celebrates once marked, from the button itself (#350)', async () => {
  const celebrate = jest.spyOn(celebration, 'celebratePlayed').mockImplementation(() => {});
  render(<MarkSelectedPlayedButton instrument="Guitar" onMark={async () => true} disabled={false} />);
  const button = screen.getByRole('button', { name: 'Mark as played on Guitar' });
  await act(async () => { fireEvent.click(button); });
  expect(celebrate).toHaveBeenCalledTimes(1);
  expect(celebrate).toHaveBeenCalledWith(button);
});

test('no celebration when the mark failed', async () => {
  const celebrate = jest.spyOn(celebration, 'celebratePlayed').mockImplementation(() => {});
  render(<MarkSelectedPlayedButton instrument="Guitar" onMark={async () => false} disabled={false} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark as played on Guitar' })); });
  expect(celebrate).not.toHaveBeenCalled();
});

test('blocked while the page is busy', () => {
  render(<MarkSelectedPlayedButton instrument="Bass" onMark={async () => true} disabled />);
  expect(screen.getByRole('button', { name: 'Mark as played on Bass' })).toBeDisabled();
});

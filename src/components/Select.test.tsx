import { fireEvent, render, screen } from '@testing-library/react';
import { Select } from './Select';
import { chooseOption } from '../test/chooseOption';

const KEYS = ['C', 'D', 'E'];

test('a menu is a combobox named by its label, shows its value, and picking returns the value', async () => {
  const onValueChange = jest.fn();
  render(<Select aria-label="Key" value="D" onValueChange={onValueChange} options={KEYS} placeholder="Select a key" />);
  const key = screen.getByRole('combobox', { name: 'Key' });
  expect(key).toHaveTextContent('D');
  await chooseOption(key, 'E');
  expect(onValueChange).toHaveBeenCalledWith('E');
});

test('an empty value shows the grey prompt', () => {
  render(<Select aria-label="Key" value="" onValueChange={() => {}} options={KEYS} placeholder="Select a key" />);
  expect(screen.getByRole('combobox', { name: 'Key' })).toHaveTextContent('Select a key');
});

test('an "All …" option is a real empty choice: shown as the value, always listed, it returns ""', async () => {
  const onValueChange = jest.fn();
  const { rerender } = render(<Select aria-label="Filter by key" value="" onValueChange={onValueChange} options={KEYS} emptyLabel="All keys" />);
  const filter = screen.getByRole('combobox', { name: 'Filter by key' });
  expect(filter).toHaveTextContent('All keys');
  rerender(<Select aria-label="Filter by key" value="D" onValueChange={onValueChange} options={KEYS} emptyLabel="All keys" />);
  await chooseOption(filter, 'All keys');
  expect(onValueChange).toHaveBeenCalledWith('');
});

test('an optional field lists "No key" only once a value is set; it returns "" and the prompt comes back', async () => {
  const onValueChange = jest.fn();
  const props = { 'aria-label': 'Key', onValueChange, options: KEYS, placeholder: 'Select a key', clearLabel: 'No key' };
  const { rerender } = render(<Select {...props} value="" />);
  const key = screen.getByRole('combobox', { name: 'Key' });
  fireEvent.keyDown(key, { key: 'Enter' });
  await screen.findByRole('option', { name: 'C' });
  expect(screen.queryByRole('option', { name: 'No key' })).toBeNull();
  fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });

  rerender(<Select {...props} value="D" />);
  await chooseOption(key, 'No key');
  expect(onValueChange).toHaveBeenLastCalledWith('');
  rerender(<Select {...props} value="" />);
  expect(key).toHaveTextContent('Select a key');
});

test('opening the list marks the chosen option as selected', async () => {
  render(<Select aria-label="Key" value="D" onValueChange={() => {}} options={KEYS} placeholder="Select a key" />);
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Key' }), { key: 'Enter' });
  expect(await screen.findByRole('option', { name: 'D' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('option', { name: 'C' })).toHaveAttribute('aria-selected', 'false');
});

test('the keyboard: arrows then Enter pick, Escape closes without a change, a letter jumps to its option', async () => {
  const onValueChange = jest.fn();
  render(<Select aria-label="Key" value="C" onValueChange={onValueChange} options={KEYS} placeholder="Select a key" />);
  const key = screen.getByRole('combobox', { name: 'Key' });

  fireEvent.keyDown(key, { key: 'Enter' });
  const listbox = await screen.findByRole('listbox');
  fireEvent.keyDown(listbox, { key: 'Escape' });
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(onValueChange).not.toHaveBeenCalled();

  fireEvent.keyDown(key, { key: 'Enter' });
  await screen.findByRole('listbox');
  fireEvent.keyDown(screen.getByRole('option', { name: 'C' }), { key: 'ArrowDown' });
  fireEvent.keyDown(screen.getByRole('option', { name: 'D' }), { key: 'Enter' });
  expect(onValueChange).toHaveBeenLastCalledWith('D');

  fireEvent.keyDown(key, { key: 'E' });
  expect(onValueChange).toHaveBeenLastCalledWith('E');
});

test('a disabled menu does not open', () => {
  render(<Select aria-label="Key" value="C" onValueChange={() => {}} options={KEYS} placeholder="Select a key" disabled />);
  const key = screen.getByRole('combobox', { name: 'Key' });
  expect(key).toBeDisabled();
  fireEvent.keyDown(key, { key: 'Enter' });
  expect(screen.queryByRole('listbox')).toBeNull();
});

test('an option can show a label other than its value', async () => {
  const onValueChange = jest.fn();
  render(<Select aria-label="My instrument" value="u1" onValueChange={onValueChange} options={[{ value: 'u1', label: 'Guitar - Fender' }, { value: 'u2', label: 'Bass - Jazz Bass' }]} placeholder="All my instruments" />);
  const mine = screen.getByRole('combobox', { name: 'My instrument' });
  expect(mine).toHaveTextContent('Guitar - Fender');
  await chooseOption(mine, 'Bass - Jazz Bass');
  expect(onValueChange).toHaveBeenCalledWith('u2');
});

test('a small menu (a sidebar filter) uses the small text', () => {
  render(<Select aria-label="Filter by key" size="sm" value="" onValueChange={() => {}} options={KEYS} emptyLabel="All keys" />);
  expect(screen.getByRole('combobox', { name: 'Filter by key' })).toHaveClass('text-sm');
});

test('a ref reaches the menu, so a page can point the user to it (focus)', () => {
  const ref = { current: null as HTMLButtonElement | null };
  render(<Select ref={ref} aria-label="Add as" value="" onValueChange={() => {}} options={KEYS} placeholder="Choose an instrument" />);
  ref.current?.focus();
  expect(screen.getByRole('combobox', { name: 'Add as' })).toHaveFocus();
});

// #293 review — a value that isn't among the options (an instrument type since removed from the
// list) still shows, and is listed, so editing a row never blanks it or drops it on save.
test('a value missing from the options still shows and is listed', async () => {
  render(<Select aria-label="Type" value="Theremin" onValueChange={() => {}} options={['Guitar', 'Bass']} placeholder="Select type" />);
  const type = screen.getByRole('combobox', { name: 'Type' });
  expect(type).toHaveTextContent('Theremin');
  fireEvent.keyDown(type, { key: 'Enter' });
  expect(await screen.findByRole('option', { name: 'Theremin' })).toHaveAttribute('aria-selected', 'true');
});

import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { AutocompleteInput } from './AutocompleteInput';

// Controlled harness so the input reflects typed/selected values like a real parent.
function Harness({ suggestions, initial = '' }: { suggestions: string[]; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="ac">Field</label>
      <AutocompleteInput id="ac" value={value} onValueChange={setValue} suggestions={suggestions} />
    </>
  );
}

const opt = (name: string) => screen.queryByRole('option', { name });
const field = () => screen.getByLabelText('Field') as HTMLInputElement;
const focus = async () => { await act(async () => { field().focus(); }); };
const type = async (text: string) => { await act(async () => { fireEvent.change(field(), { target: { value: text } }); }); };
const press = async (key: string) => {
  let notPrevented = true;
  await act(async () => { notPrevented = fireEvent.keyDown(field(), { key }); });
  return notPrevented;
};
const closed = () => waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());

test('opens on focus and lists the filtered suggestions', async () => {
  render(<Harness suggestions={['The Beatles', 'The Who']} />);
  await focus();
  expect(opt('The Beatles')).toBeInTheDocument();
  expect(opt('The Who')).toBeInTheDocument();
});

test('typing filters case-insensitively', async () => {
  render(<Harness suggestions={['The Beatles', 'The Who']} />);
  await focus();
  await type('who');
  expect(opt('The Who')).toBeInTheDocument();
  expect(opt('The Beatles')).not.toBeInTheDocument();
});

test('hides the list on a single EXACT match (no 1-item list of what you typed)', async () => {
  render(<Harness suggestions={['The Beatles']} />);
  await focus();
  await type('The Beatles');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

test('ArrowDown highlights then Enter selects', async () => {
  render(<Harness suggestions={['The Beatles', 'The Who']} />);
  await focus();
  await press('ArrowDown');
  expect(field()).toHaveAttribute('aria-activedescendant', opt('The Beatles')!.id);
  await press('Enter');
  expect(field().value).toBe('The Beatles');
  await closed();
});

test('Enter does not submit a surrounding form while picking', async () => {
  const onSubmit = jest.fn(e => e.preventDefault());
  render(<form onSubmit={onSubmit}><Harness suggestions={['The Beatles']} /></form>);
  await focus();
  await press('ArrowDown');
  await press('Enter');
  expect(onSubmit).not.toHaveBeenCalled();
});

test('Enter with NO option highlighted still does not submit the form', async () => {
  const onSubmit = jest.fn(e => e.preventDefault());
  render(<form onSubmit={onSubmit}><Harness suggestions={['The Beatles']} /></form>);
  await focus();
  await type('Something not in the list');
  await press('Enter');
  expect(onSubmit).not.toHaveBeenCalled();
});

test('autoComplete is off (no browser autofill over the list)', () => {
  render(<Harness suggestions={['The Beatles']} />);
  expect(field()).toHaveAttribute('autocomplete', 'off');
});

test('clicking an option selects it and closes the list', async () => {
  render(<Harness suggestions={['The Beatles', 'The Who']} />);
  await focus();
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'The Who' })); });
  expect(field().value).toBe('The Who');
  await closed();
});

test('exposes combobox a11y wiring on the input', async () => {
  render(<Harness suggestions={['The Beatles']} />);
  expect(field()).toHaveAttribute('role', 'combobox');
  await focus();
  expect(field()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
});

// #187: Escape belongs to the list only while it is open; with the list closed it goes on
// to the page (Esc on a song goes back to the Songlist).
test('Escape closes the list and is used up only then', async () => {
  render(<Harness suggestions={['The Beatles', 'The Who']} />);
  await focus();
  expect(opt('The Beatles')).toBeInTheDocument();
  expect(await press('Escape')).toBe(false); // preventDefault → dispatchEvent returns false
  await closed();
  expect(await press('Escape')).toBe(true);
});

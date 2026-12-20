import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { Combobox, type ComboboxOption } from './Combobox';
import { useKeyboardShortcut } from '../hooks/useKeyboardShortcut';

// #313: the type-to-filter brick, on Ariakit. Tested through roles and keys only.
function Harness({ options, onPick = () => {}, onSubmit, onPageEscape = () => {}, openOnFocus, emptyMessage, listLabel }: {
  options: ComboboxOption[];
  listLabel?: string;
  openOnFocus?: boolean;
  emptyMessage?: string;
  onPick?: (option: ComboboxOption) => void;
  onSubmit?: (e: React.FormEvent) => void;
  onPageEscape?: () => void;
}) {
  const [text, setText] = useState('');
  // The page's own Escape, as on a song (#187): back to the Songlist, also from a field.
  useKeyboardShortcut('Escape', onPageEscape, { inFields: true });
  return (
    <form onSubmit={onSubmit ?? (e => e.preventDefault())}>
      <Combobox
        aria-label="Artist"
        value={text}
        onValueChange={setText}
        options={options.filter(o => o.label.toLowerCase().includes(text.toLowerCase()))}
        onPick={option => { setText(option.label); onPick(option); }}
        openOnFocus={openOnFocus}
        emptyMessage={emptyMessage}
        listLabel={listLabel}
      />
    </form>
  );
}

const bands = [
  { value: 'beatles', label: 'The Beatles' },
  { value: 'who', label: 'The Who' },
];

const type = async (input: HTMLElement, text: string) => {
  await act(async () => { fireEvent.change(input, { target: { value: text } }); });
};
// Returns false when the key was used up (preventDefault).
const key = async (input: HTMLElement, k: string) => {
  let notPrevented = true;
  await act(async () => { notPrevented = fireEvent.keyDown(input, { key: k }); });
  return notPrevented;
};

test('typing lists the matching options; the arrows and Enter pick one, without submitting the form', async () => {
  const onSubmit = jest.fn(e => e.preventDefault());
  const onPick = jest.fn();
  render(<Harness options={bands} onPick={onPick} onSubmit={onSubmit} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });

  await type(input, 'the');
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['The Beatles', 'The Who']);

  await key(input, 'ArrowDown');
  await key(input, 'ArrowDown');
  await key(input, 'Enter');
  expect(onPick).toHaveBeenCalledWith({ value: 'who', label: 'The Who' });
  expect(input).toHaveValue('The Who');
  expect(onSubmit).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
});

// #38 / #187: one Escape closes one thing. The prototype showed Ariakit closing the list AND
// letting the page's Escape go back to the Songlist.
test('Escape with the list open closes it and stops there; with the list closed it reaches the page', async () => {
  const onPageEscape = jest.fn();
  render(<Harness options={bands} onPageEscape={onPageEscape} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });

  await type(input, 'the');
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(await key(input, 'Escape')).toBe(false);
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
  expect(onPageEscape).not.toHaveBeenCalled();

  await key(input, 'Escape');
  expect(onPageEscape).toHaveBeenCalledTimes(1);
});

test('leaving the field (Tab) closes the list without picking anything', async () => {
  const onPick = jest.fn();
  render(<><Harness options={bands} onPick={onPick} /><input aria-label="Next field" /></>);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await type(input, 'the');
  await key(input, 'ArrowDown');
  await act(async () => { screen.getByRole('textbox', { name: 'Next field' }).focus(); });
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
  expect(onPick).not.toHaveBeenCalled();
  expect(input).toHaveValue('the');
});

test('openOnFocus lists the options as soon as the field gets focus; without it, typing opens the list', async () => {
  const { unmount } = render(<Harness options={bands} openOnFocus />);
  await act(async () => { screen.getByRole('combobox', { name: 'Artist' }).focus(); });
  expect(screen.getAllByRole('option')).toHaveLength(2);
  unmount();

  render(<Harness options={bands} />);
  await act(async () => { screen.getByRole('combobox', { name: 'Artist' }).focus(); });
  expect(screen.queryByRole('option')).toBeNull();
});

test('no list at all while no option matches, so Escape goes to the page', async () => {
  const onPageEscape = jest.fn();
  render(<Harness options={bands} openOnFocus onPageEscape={onPageEscape} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await type(input, 'zzz');
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(input).toHaveAttribute('aria-expanded', 'false');
  await key(input, 'Escape');
  expect(onPageEscape).toHaveBeenCalledTimes(1);
});

test('after Escape closed the list, typing opens it again', async () => {
  render(<Harness options={bands} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await type(input, 'the');
  await key(input, 'Escape');
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
  await type(input, 'the w');
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['The Who']);
});

// Ariakit hands keys on to the highlighted option (a second, proxied event): Escape must be
// used up there too, or the page sees it.
test('Escape with an option highlighted closes the list and stops there', async () => {
  const onPageEscape = jest.fn();
  render(<Harness options={bands} onPageEscape={onPageEscape} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await type(input, 'the');
  await key(input, 'ArrowDown');
  expect(input).toHaveAttribute('aria-activedescendant');
  expect(await key(input, 'Escape')).toBe(false);
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
  expect(onPageEscape).not.toHaveBeenCalled();
});

test('with an empty message, a search that matches nothing says so, and Escape closes that list', async () => {
  const onPageEscape = jest.fn();
  render(<Harness options={bands} emptyMessage="No genres found" onPageEscape={onPageEscape} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await type(input, 'zzz');
  expect(screen.getByRole('listbox')).toHaveTextContent('No genres found');
  expect(screen.queryByRole('option')).toBeNull();
  expect(await key(input, 'Escape')).toBe(false);
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  expect(onPageEscape).not.toHaveBeenCalled();
});

// Drawn above the page (#313): never clipped by a card with overflow hidden around the field.
test('the list is drawn outside the field\'s container, at the end of the page', async () => {
  render(<div data-testid="card" style={{ overflow: 'hidden' }}><Harness options={bands} openOnFocus /></div>);
  await act(async () => { screen.getByRole('combobox', { name: 'Artist' }).focus(); });
  const list = screen.getByRole('listbox');
  expect(screen.getByTestId('card')).not.toContainElement(list);
});

// As before #313: one ↓ on a closed list opens it with the first option highlighted, so ↓ Enter
// picks it.
test('ArrowDown on a closed list opens it and highlights the first option', async () => {
  const onPick = jest.fn();
  render(<Harness options={bands} onPick={onPick} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await act(async () => { input.focus(); });
  expect(screen.queryByRole('listbox')).toBeNull();
  await key(input, 'ArrowDown');
  expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'The Beatles' }).id);
  await key(input, 'Enter');
  expect(onPick).toHaveBeenCalledWith({ value: 'beatles', label: 'The Beatles' });
});

// Sessions (#336): options in titled groups; the same value can sit in two groups.
test('options with a group are listed under that group\'s title, in order', async () => {
  const grouped: ComboboxOption[] = [
    { value: 'song:1', label: 'Pixies — Debaser', group: 'Recent' },
    { value: 'song:1', label: 'Pixies — Debaser', group: 'Songs' },
    { value: 'song:2', label: 'The Breeders — Cannonball', group: 'Songs' },
    { value: 'topic:1', label: 'Scales', group: 'Topics' },
  ];
  render(<Harness options={grouped} openOnFocus listLabel="Entry 1 suggestions" />);
  await act(async () => { screen.getByRole('combobox', { name: 'Artist' }).focus(); });
  expect(screen.getByRole('listbox', { name: 'Entry 1 suggestions' })).toBeInTheDocument();
  const groups = screen.getAllByRole('group');
  expect(groups.map(g => g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent))
    .toEqual(['Recent', 'Songs', 'Topics']);
  expect(within(screen.getByRole('group', { name: 'Songs' })).getAllByRole('option').map(o => o.textContent))
    .toEqual(['Pixies — Debaser', 'The Breeders — Cannonball']);
  expect(within(screen.getByRole('group', { name: 'Recent' })).getAllByRole('option')).toHaveLength(1);
});

// Add an entry (#337): a draft shows its badge after the label, inside the option.
test('an option can show extra content after its label', async () => {
  const withBadge: ComboboxOption[] = [{ value: 'c1', label: 'Pixies — Debaser', suffix: <span>Draft</span> }];
  render(<Harness options={withBadge} openOnFocus />);
  await act(async () => { screen.getByRole('combobox', { name: 'Artist' }).focus(); });
  expect(screen.getByRole('option')).toHaveTextContent('Pixies — DebaserDraft');
});

// Review #313: Enter never submits the form from the field, list open or closed (as before
// the brick: a pick, then Enter, must not log a Sessions entry nor save a song).
test('Enter with the list closed is used up too', async () => {
  render(<Harness options={bands} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await act(async () => { input.focus(); });
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(await key(input, 'Enter')).toBe(false);
});

// Review #313: a <Field>'s help or error line stays tied to the field.
test('the field passes on aria-describedby and aria-invalid', () => {
  render(<Combobox aria-label="Genres" aria-describedby="genres-error" aria-invalid value="" onValueChange={() => {}} options={[]} onPick={() => {}} />);
  const input = screen.getByRole('combobox', { name: 'Genres' });
  expect(input).toHaveAttribute('aria-describedby', 'genres-error');
  expect(input).toHaveAttribute('aria-invalid', 'true');
});

// Review #313: ↓ on a list showing only its empty message highlights nothing later on.
test('↓ on an empty list leaves no highlight waiting for the next results', async () => {
  render(<Harness options={bands} emptyMessage="Nothing found" />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await act(async () => { input.focus(); });
  await type(input, 'zzz');
  await key(input, 'Escape');
  await key(input, 'ArrowDown');
  expect(screen.getByText('Nothing found')).toBeInTheDocument();
  await key(input, 'Escape');
  await type(input, 'the');
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(input).not.toHaveAttribute('aria-activedescendant');
});

// The row that creates what's typed stands apart, in the accent colour.
test('a create option is set apart in the accent colour', async () => {
  const withCreate: ComboboxOption[] = [...bands, { value: 'new', label: 'Create "The"', create: true }];
  render(<Harness options={withCreate} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await type(input, 'the');
  expect(screen.getByRole('option', { name: 'Create "The"' })).toHaveClass('text-accent-text');
  expect(screen.getByRole('option', { name: 'The Who' })).not.toHaveClass('text-accent-text');
});

// Found in Chrome (Add an entry, #337): a ↓ pressed while nothing matches and there is no empty
// message (no list at all) must not highlight the results that come later.
test('↓ with nothing to show leaves no highlight waiting for the next results', async () => {
  render(<Harness options={bands} />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await act(async () => { input.focus(); });
  await type(input, 'zzz');
  await key(input, 'ArrowDown');
  await key(input, 'Escape');
  await type(input, 'the');
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(input).not.toHaveAttribute('aria-activedescendant');
});

// #370: a long label ends in "…" inside its own box; what follows it (a badge) keeps its size.
test('a label truncates in its own box, the extra content after it does not shrink', async () => {
  const long: ComboboxOption[] = [{ value: 'c1', label: 'A very long name '.repeat(8), suffix: <span>Draft</span> }];
  render(<Harness options={long} openOnFocus />);
  await act(async () => { screen.getByRole('combobox', { name: 'Artist' }).focus(); });
  const [label, extra] = Array.from(screen.getByRole('option').children);
  expect(label).toHaveClass('min-w-0', 'truncate');
  expect(extra).toHaveClass('shrink-0');
});

// #372: the picked mode. The screen gives the picked name and gets what is typed; the brick shows
// the name at rest, selects it whenever it shows it to someone in the field, and puts it back.
function PickedHarness({ initial = 'beatles' }: { initial?: string }) {
  const [pickedValue, setPickedValue] = useState(initial);
  const [search, setSearch] = useState('');
  return (
    <>
      <Combobox
        aria-label="Band"
        pickedLabel={bands.find(b => b.value === pickedValue)?.label ?? ''}
        onSearchChange={setSearch}
        options={bands.filter(b => b.label.toLowerCase().includes(search.trim().toLowerCase()))}
        onPick={option => setPickedValue(option.value)}
        openOnFocus
      />
      <output aria-label="search">{search}</output>
    </>
  );
}
const band = () => screen.getByRole('combobox', { name: 'Band' }) as HTMLInputElement;
const selected = (input: HTMLInputElement) => input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0);

test('picked mode: the field shows the picked name, selected on entering; typing searches', async () => {
  render(<PickedHarness />);
  expect(band()).toHaveValue('The Beatles');
  expect(band()).toHaveAttribute('spellcheck', 'false');
  expect(band()).toHaveClass('truncate');
  await act(async () => { band().focus(); });
  expect(selected(band())).toBe('The Beatles');
  await type(band(), 'who');
  expect(screen.getByLabelText('search')).toHaveTextContent('who');
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['The Who']);
});

test('picked mode: after a pick the new name is shown, selected, and the search is empty again', async () => {
  render(<PickedHarness />);
  await act(async () => { band().focus(); });
  await type(band(), 'who');
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'The Who' })); });
  expect(band()).toHaveValue('The Who');
  expect(selected(band())).toBe('The Who'); // typing now replaces it, never "The Whojaz"
  expect(screen.getByLabelText('search')).toBeEmptyDOMElement();
});

test('picked mode: leaving the field, or one Escape, puts the name back over what was typed', async () => {
  render(<PickedHarness />);
  await act(async () => { band().focus(); });
  await type(band(), 'zz');
  await act(async () => { band().blur(); });
  expect(band()).toHaveValue('The Beatles');
  expect(screen.getByLabelText('search')).toBeEmptyDOMElement();

  await act(async () => { band().focus(); });
  await type(band(), 'who');
  expect(await key(band(), 'Escape')).toBe(false); // used up: the page's Escape doesn't act too
  expect(band()).toHaveAttribute('aria-expanded', 'false');
  expect(band()).toHaveValue('The Beatles');
  expect(selected(band())).toBe('The Beatles');
});

test('picked mode: a second press, the cursor already in, selects the name and opens the list', async () => {
  render(<PickedHarness />);
  await act(async () => { band().focus(); });
  await key(band(), 'Escape'); // the list closes
  band().setSelectionRange(3, 3);
  let caretMoves = true;
  await act(async () => { caretMoves = fireEvent.mouseDown(band()); });
  expect(caretMoves).toBe(false); // Chrome would put the caret under the pointer after the click
  expect(selected(band())).toBe('The Beatles');
  expect(band()).toHaveAttribute('aria-expanded', 'true');
});

test('text mode is unchanged: no selecting, no truncating, the spell check left alone', async () => {
  render(<Harness options={bands} openOnFocus />);
  const input = screen.getByRole('combobox', { name: 'Artist' }) as HTMLInputElement;
  expect(input).not.toHaveClass('truncate');
  expect(input).not.toHaveAttribute('spellcheck');
  await type(input, 'the');
  input.setSelectionRange(3, 3);
  await act(async () => { fireEvent.mouseDown(input); });
  expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
});

// #395: a field that adds shows its glyph at its start; the glyph says nothing to a screen reader
// (the field's name does).
test('a lead glyph shows at the start of the field, hidden from assistive tech', () => {
  render(<Combobox aria-label="Add a song or topic" value="" onValueChange={() => {}} options={[]} onPick={() => {}} lead="＋" />);
  const glyph = screen.getByText('＋');
  expect(glyph).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('combobox', { name: 'Add a song or topic' })).toBeInTheDocument();
});

// #395: after a pick with the pointer, the cursor stays in the field for the next one (the option
// clicked disappears with the list, and focus would otherwise fall to the page).
test('after a click on an option, the cursor is back in the field', async () => {
  render(<Harness options={bands} openOnFocus />);
  const input = screen.getByRole('combobox', { name: 'Artist' });
  await act(async () => { input.focus(); });
  const option = await screen.findByRole('option', { name: 'The Who' });
  await act(async () => { option.focus(); fireEvent.click(option); });
  await waitFor(() => expect(input).toHaveFocus());
});

import * as React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { SongForm } from '../components/SongForm';
import type { CreateSongDTO } from '../services/songService';
import { chooseOption } from '../test/chooseOption';

const baseForm: CreateSongDTO = {
  title: '',
  artist: '',
  album: '',
  notes: '',
  bpm: null,
  key: '',
  mode: '',
  timeSignature: '',
  pitchStandard: undefined,
  genre: [],
  technique: [],
  instrument: [],
  instrumentDifficulty: {},
  instrumentTuning: {},
  instrumentLinks: {},
  streamingLinks: []
};

function renderForm(overrides: Partial<CreateSongDTO> = {}, extraProps: Partial<React.ComponentProps<typeof SongForm>> = {}) {
  const form = { ...baseForm, ...overrides } as CreateSongDTO;
  const onChange = jest.fn();
  const onSetDurationSeconds = jest.fn();
  const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
  const onSetStreamingLinks = jest.fn();
  render(
    <SongForm
      mode="add"
      form={form}
      loading={false}
      onChange={onChange}
      onSetDurationSeconds={onSetDurationSeconds}
      onToggleGenre={jest.fn()}
      onToggleLanguage={jest.fn()}
      onChangeInstruments={extraProps.onChangeInstruments || jest.fn()}
      onSetTechniques={jest.fn()}
      onSetMyInstrumentUid={jest.fn()}
      onToggleTechnique={jest.fn()}
      onSubmit={onSubmit}
      onSetStreamingLinks={onSetStreamingLinks}
      suggestedAlbums={extraProps.suggestedAlbums || ['Revolver']}
      suggestedArtists={extraProps.suggestedArtists || ['The Beatles']}
    />
  );
  return { onChange, onSetDurationSeconds, onSetStreamingLinks };
}

// The changed field, as the form's onChange receives it.
const changed = (onChange: jest.Mock) => onChange.mock.calls.map(([e]) => ({ name: e.target.name, value: e.target.value }));

test('updates time signature select and calls onChange', async () => {
  const { onChange } = renderForm();
  fireEvent.click(screen.getByText('Details'));
  await chooseOption(screen.getByRole('combobox', { name: 'Time Signature' }), '4/4');
  expect(changed(onChange)).toEqual([{ name: 'timeSignature', value: '4/4' }]);
});

// #301 — Key, Mode and Time signature are styled menus (the Select brick): empty, each shows its
// prompt; set, each can be cleared from its list.
test('Key, Mode and Time signature show their prompt while empty', () => {
  renderForm();
  fireEvent.click(screen.getByText('Details'));
  expect(screen.getByRole('combobox', { name: 'Key' })).toHaveTextContent('Select a key');
  expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveTextContent('Select a mode');
  expect(screen.getByRole('combobox', { name: 'Time Signature' })).toHaveTextContent('Select a time signature');
});

test.each([
  ['Key', { key: 'E' }, 'No key', 'key'],
  ['Mode', { mode: 'Minor' }, 'No mode', 'mode'],
  ['Time Signature', { timeSignature: '3/4' }, 'No time signature', 'timeSignature'],
] as const)('a set %s is cleared from its list', async (label, overrides, clearLabel, name) => {
  const { onChange } = renderForm(overrides);
  fireEvent.click(screen.getByText('Details'));
  await chooseOption(screen.getByRole('combobox', { name: label }), clearLabel);
  expect(changed(onChange)).toEqual([{ name, value: '' }]);
});

// #303 — "Add an instrument" is an action menu on the Select brick: a pick adds the instrument,
// then the menu goes back to its prompt; instruments already on the song aren't offered.
test('"Add an instrument" adds the picked instrument and returns to its prompt', async () => {
  const onChangeInstruments = jest.fn();
  renderForm({ instrument: ['Guitar'] }, { onChangeInstruments });
  const menu = screen.getByRole('combobox', { name: 'Add an instrument' });
  expect(menu).toHaveTextContent('Select an instrument to add');
  await chooseOption(menu, 'Bass');
  expect(onChangeInstruments).toHaveBeenCalledWith(['Guitar', 'Bass']);
  expect(menu).toHaveTextContent('Select an instrument to add');
  fireEvent.keyDown(menu, { key: 'Enter' });
  expect(await screen.findByRole('option', { name: 'Bass' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Guitar' })).toBeNull();
});

test('renders the Duration (m:ss) field and shows stored seconds as m:ss', () => {
  renderForm({ durationSeconds: 210 }); // 3:30
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  expect(input.value).toBe('3:30');
});

test('an empty duration renders blank', () => {
  renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  expect(input.value).toBe('');
});

test('parses m:ss input and commits seconds on blur, canonicalising the display', () => {
  const { onSetDurationSeconds } = renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '3:30' } });
  fireEvent.blur(input);
  expect(onSetDurationSeconds).toHaveBeenCalledWith(210);
  expect(input.value).toBe('3:30');
});

test('reads a bare number as whole minutes', () => {
  const { onSetDurationSeconds } = renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '4' } });
  fireEvent.blur(input);
  expect(onSetDurationSeconds).toHaveBeenCalledWith(240);
  expect(input.value).toBe('4:00');
});

test('a single-digit seconds part is read as tens (3:3 → 3:30)', () => {
  const { onSetDurationSeconds } = renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '3:3' } });
  fireEvent.blur(input);
  expect(onSetDurationSeconds).toHaveBeenCalledWith(210);
  expect(input.value).toBe('3:30');
});

test('invalid input shows an error, keeps the text, and does not commit', () => {
  const { onSetDurationSeconds } = renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '3,3' } });
  fireEvent.blur(input);
  expect(onSetDurationSeconds).not.toHaveBeenCalled(); // value left unchanged
  expect(input.value).toBe('3,3'); // text preserved for correction
  expect(screen.getByText(/seconds must be 0–59/i)).toBeInTheDocument();
});

test('seconds over 59 are rejected with an error (3:60)', () => {
  const { onSetDurationSeconds } = renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '3:60' } });
  fireEvent.blur(input);
  expect(onSetDurationSeconds).not.toHaveBeenCalled();
  expect(screen.getByText(/seconds must be 0–59/i)).toBeInTheDocument();
});

test('correcting the input clears the error on change', () => {
  renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '3:60' } });
  fireEvent.blur(input);
  expect(screen.getByText(/seconds must be 0–59/i)).toBeInTheDocument();
  fireEvent.change(input, { target: { value: '3:30' } });
  expect(screen.queryByText(/seconds must be 0–59/i)).not.toBeInTheDocument();
});

// No one-item list of exactly what's typed (the field already holds the only suggestion).
test('hides artist suggestions when exact single match', async () => {
  renderForm({ artist: 'The Beatles' }, { suggestedArtists: ['The Beatles'] });
  await act(async () => { (screen.getByLabelText('Artist') as HTMLInputElement).focus(); });
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

test('hides album suggestions when exact single match (parity with artist)', async () => {
  renderForm({ album: 'Revolver' }, { suggestedAlbums: ['Revolver', 'Rubber Soul'] });
  fireEvent.click(screen.getByText('Details'));
  await act(async () => { (screen.getByLabelText('Album') as HTMLInputElement).focus(); });
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

test('focusing Artist lists the suggestions, and picking one sets the artist', async () => {
  const { onChange } = renderForm({ artist: '' }, { suggestedArtists: ['The Beatles', 'The Who'] });
  await act(async () => { (screen.getByLabelText('Artist') as HTMLInputElement).focus(); });
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'The Who' })); });
  expect(changed(onChange)).toContainEqual({ name: 'artist', value: 'The Who' });
});

// Keyboard navigation on the multi-select search comboboxes (Genres, Languages).
// Regression: typing then ArrowDown highlighted nothing and Enter submitted the
// form instead of selecting a suggestion.
function renderWithCallbacks() {
  const onToggleGenre = jest.fn();
  const onToggleLanguage = jest.fn();
  const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
  render(
    <SongForm
      mode="add"
      form={baseForm}
      loading={false}
      onChange={jest.fn()}
      onSetDurationSeconds={jest.fn()}
      onToggleGenre={onToggleGenre}
      onToggleLanguage={onToggleLanguage}
      onChangeInstruments={jest.fn()}
      onSetTechniques={jest.fn()}
      onSetMyInstrumentUid={jest.fn()}
      onToggleTechnique={jest.fn()}
      onSubmit={onSubmit}
      suggestedAlbums={[]}
      suggestedArtists={[]}
    />,
  );
  return { onToggleGenre, onToggleLanguage, onSubmit };
}

const openDetails = () => fireEvent.click(screen.getByText('Details'));
const focusField = async (input: HTMLElement) => { await act(async () => { input.focus(); }); };
const typeIn = async (input: HTMLElement, value: string) => { await act(async () => { fireEvent.change(input, { target: { value } }); }); };
const pressIn = async (input: HTMLElement, key: string) => { await act(async () => { fireEvent.keyDown(input, { key }); }); };

test('genre combobox: ArrowDown highlights then Enter selects it, without submitting the form', async () => {
  const { onToggleGenre, onSubmit } = renderWithCallbacks();
  openDetails();
  const input = screen.getByPlaceholderText('Search or select a genre');
  await focusField(input);
  await typeIn(input, 'blues');
  await pressIn(input, 'ArrowDown');
  await pressIn(input, 'Enter');
  expect(onToggleGenre).toHaveBeenCalledWith('Blues');
  expect(onSubmit).not.toHaveBeenCalled();
});

test('genre combobox: Enter with no highlight neither selects nor submits', async () => {
  const { onToggleGenre, onSubmit } = renderWithCallbacks();
  openDetails();
  const input = screen.getByPlaceholderText('Search or select a genre');
  await focusField(input);
  await typeIn(input, 'blues');
  await pressIn(input, 'Enter');
  expect(onToggleGenre).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});

test('language combobox: ArrowDown + Enter selects the highlighted language (parity with genre)', async () => {
  const { onToggleLanguage, onSubmit } = renderWithCallbacks();
  openDetails();
  const input = screen.getByPlaceholderText('Search or select a language');
  await focusField(input);
  await typeIn(input, 'french');
  await pressIn(input, 'ArrowDown');
  await pressIn(input, 'Enter');
  expect(onToggleLanguage).toHaveBeenCalledWith('French');
  expect(onSubmit).not.toHaveBeenCalled();
});

// #313 (variant B): a pick empties the search and closes the list; the value shows as a chip.
test('genre combobox: opens on focus; a click picks the genre, empties the search and closes the list', async () => {
  const { onToggleGenre } = renderWithCallbacks();
  openDetails();
  const input = screen.getByPlaceholderText('Search or select a genre') as HTMLInputElement;
  await focusField(input);
  expect(screen.getAllByRole('option').length).toBeGreaterThan(1);
  await typeIn(input, 'blu');
  await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Blues' })); });
  expect(onToggleGenre).toHaveBeenCalledWith('Blues');
  expect(input.value).toBe('');
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
});

test('genre combobox: picked genres show as chips and leave the list; nothing matching says so', async () => {
  render(
    <SongForm
      mode="add"
      form={{ ...baseForm, genre: ['Blues'] } as CreateSongDTO}
      loading={false}
      onChange={jest.fn()}
      onSetDurationSeconds={jest.fn()}
      onToggleGenre={jest.fn()}
      onToggleLanguage={jest.fn()}
      onChangeInstruments={jest.fn()}
      onSetTechniques={jest.fn()}
      onSetMyInstrumentUid={jest.fn()}
      onToggleTechnique={jest.fn()}
      onSubmit={jest.fn()}
    />,
  );
  openDetails();
  expect(screen.getByRole('button', { name: /Remove Blues/i })).toBeInTheDocument();
  const input = screen.getByPlaceholderText('Search or select a genre');
  await focusField(input);
  await typeIn(input, 'blues');
  expect(screen.queryByRole('option', { name: 'Blues' })).not.toBeInTheDocument();
  expect(screen.getByRole('listbox')).toHaveTextContent('No genres found');
});

test('genre combobox: ARIA wiring; options are not tab stops', async () => {
  renderWithCallbacks();
  openDetails();
  const input = screen.getByPlaceholderText('Search or select a genre');
  expect(input).toHaveAttribute('role', 'combobox');
  await focusField(input);
  await typeIn(input, 'a'); // several matches
  expect(input).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
  const options = screen.getAllByRole('option');
  expect(options.length).toBeGreaterThan(1);
  // Options are not tab stops: Tab leaves the combobox instead of entering the list.
  expect(options[0]).toHaveAttribute('tabindex', '-1');
  await pressIn(input, 'ArrowDown');
  expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id);
});
describe('streaming links of a Songlist song (#108)', () => {
  const addLink = (url: string, label = '') => {
    fireEvent.change(screen.getByLabelText('Link URL'), { target: { value: url } });
    if (label) fireEvent.change(screen.getByLabelText('Link label (optional)'), { target: { value: label } });
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }));
  };

  test('pasting a URL and clicking Add link adds it to the song', () => {
    const { onSetStreamingLinks } = renderForm();
    addLink('https://radiohead.bandcamp.com/track/creep');
    expect(onSetStreamingLinks).toHaveBeenCalledWith([{ url: 'https://radiohead.bandcamp.com/track/creep' }]);
  });

  test('a label typed with the URL is kept', () => {
    const { onSetStreamingLinks } = renderForm();
    addLink('https://www.youtube.com/watch?v=abc', 'Live 1985');
    expect(onSetStreamingLinks).toHaveBeenCalledWith([{ url: 'https://www.youtube.com/watch?v=abc', label: 'Live 1985' }]);
  });

  test('a link without a label is named after its site', () => {
    renderForm({ streamingLinks: [
      { url: 'https://youtu.be/XFkzRNyygfk' },
      { url: 'https://radiohead.bandcamp.com/track/creep' },
      { url: 'https://www.ultimate-guitar.com/tab/123' },
      { url: 'https://open.spotify.com/track/abc', label: 'Studio' },
    ] });
    expect(screen.getByRole('link', { name: 'YouTube' })).toHaveAttribute('href', 'https://youtu.be/XFkzRNyygfk');
    expect(screen.getByRole('link', { name: 'Bandcamp' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ultimate-guitar.com' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Studio' })).toBeInTheDocument();
  });

  test('a link opens in a new tab without giving the site access to the app', () => {
    renderForm({ streamingLinks: [{ url: 'https://youtu.be/XFkzRNyygfk' }] });
    const link = screen.getByRole('link', { name: 'YouTube' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test.each([
    ['a javascript: link', 'javascript:alert(1)', '', /http:\/\/ or https:\/\//],
    ['a data: link', 'data:text/html,hi', '', /http:\/\/ or https:\/\//],
    ['a URL over 2048 characters', `https://a.example/${'x'.repeat(2031)}`, '', /at most 2048/],
    ['a label over 100 characters', 'https://a.example', 'x'.repeat(101), /at most 100/],
  ])('%s is refused with a message', (_name, url, label, message) => {
    const { onSetStreamingLinks } = renderForm();
    addLink(url, label);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(onSetStreamingLinks).not.toHaveBeenCalled();
  });

  test('an 11th link is refused with a message', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ url: `https://a.example/${i}` }));
    const { onSetStreamingLinks } = renderForm({ streamingLinks: ten });
    addLink('https://a.example/11');
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 10 links/);
    expect(onSetStreamingLinks).not.toHaveBeenCalled();
  });

  test('✕ removes a link', () => {
    const { onSetStreamingLinks } = renderForm({ streamingLinks: [{ url: 'https://youtu.be/a' }, { url: 'https://a.example/b' }] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove YouTube link' }));
    expect(onSetStreamingLinks).toHaveBeenCalledWith([{ url: 'https://a.example/b' }]);
  });
});

describe('Catalog links in a Songlist song (#110)', () => {
  test('Catalog links come first, with a Catalog badge; personal links have none', () => {
    renderForm({ streamingLinks: [
      { url: 'https://radiohead.bandcamp.com/track/creep' },
      { label: 'Spotify', url: 'https://open.spotify.com/track/abc', source: 'catalog' },
    ] });
    const links = screen.getAllByRole('link');
    expect(links.map(l => l.textContent)).toEqual(['Spotify', 'Bandcamp']);
    expect(screen.getAllByText('Catalog')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Spotify' }).closest('div')).toHaveTextContent('Catalog');
  });

  test('Catalog links do not count toward the 10 links of your own', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ url: `https://a.example/${i}` }));
    const marked = [
      { label: 'YouTube', url: 'https://youtu.be/a', source: 'catalog' as const },
      { label: 'Spotify', url: 'https://open.spotify.com/track/b', source: 'catalog' as const },
      { label: 'Deezer', url: 'https://www.deezer.com/track/1', source: 'catalog' as const },
    ];
    const { onSetStreamingLinks } = renderForm({ streamingLinks: [...marked, ...nine] });
    fireEvent.change(screen.getByLabelText('Link URL'), { target: { value: 'https://a.example/10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSetStreamingLinks).toHaveBeenCalledWith([...marked, ...nine, { url: 'https://a.example/10' }]);
  });

  test('a Catalog link can be removed from the copy, keeping the others in their order', () => {
    const mine = { url: 'https://radiohead.bandcamp.com/track/creep' };
    const { onSetStreamingLinks } = renderForm({ streamingLinks: [
      mine,
      { label: 'Spotify', url: 'https://open.spotify.com/track/abc', source: 'catalog' },
    ] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Spotify link' }));
    expect(onSetStreamingLinks).toHaveBeenCalledWith([mine]);
  });
});

test('the Links bar opens instrument links in a new tab without access to the app (#114)', () => {
  renderForm({ instrumentLinks: { Guitar: [{ url: 'https://youtu.be/lesson', label: 'Lesson' }] } });
  const link = screen.getByRole('link', { name: /Lesson/ });
  expect(link).toHaveAttribute('href', 'https://youtu.be/lesson');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(link).toHaveTextContent('Guitar');
});

test('the Links bar never shows a stored link that is not http(s) (#114)', () => {
  renderForm({ instrumentLinks: { Guitar: [{ url: 'data:text/html,hi', label: 'Bad' }, { url: 'https://youtu.be/ok', label: 'Good' }] } });
  expect(screen.queryByRole('link', { name: /Bad/ })).toBeNull();
  expect(screen.queryByText('Bad', { selector: '.truncate' })).toBeNull();
  expect(screen.getByRole('link', { name: /Good/ })).toHaveAttribute('href', 'https://youtu.be/ok');
});

test('an invalid duration is announced at once (role="alert") (#27)', () => {
  renderForm({ durationSeconds: null });
  fireEvent.click(screen.getByText('Details'));
  const input = screen.getByLabelText('Duration (m:ss)');
  fireEvent.change(input, { target: { value: '3,3' } });
  fireEvent.blur(input);
  expect(screen.getByRole('alert')).toHaveTextContent(/seconds must be 0–59/i);
});

// #211: a song typed by hand is suggested to the Catalog unless its owner unchecks the box.
describe('Suggest this song for the Catalog (#211)', () => {
  const box = () => screen.getByRole('checkbox', { name: 'Suggest this song for the Catalog' });

  function renderWithSuggestion(overrides: Partial<CreateSongDTO>) {
    const onSetCatalogSuggestion = jest.fn();
    render(
      <SongForm
        mode="add"
        form={{ ...baseForm, ...overrides } as CreateSongDTO}
        loading={false}
        onChange={jest.fn()}
        onToggleGenre={jest.fn()}
        onToggleLanguage={jest.fn()}
        onChangeInstruments={jest.fn()}
        onSetTechniques={jest.fn()}
        onSetMyInstrumentUid={jest.fn()}
        onToggleTechnique={jest.fn()}
        onSubmit={jest.fn()}
        onSetCatalogSuggestion={onSetCatalogSuggestion}
      />
    );
    return { onSetCatalogSuggestion };
  }

  test('is checked for a suggested song and says what is shared and what never is', () => {
    renderWithSuggestion({ catalogSuggestion: 'suggested' });
    expect(box()).toBeChecked();
    expect(screen.getByText(/never your notes or instruments/i)).toBeInTheDocument();
    expect(screen.getByText(/uncheck it for your own compositions/i)).toBeInTheDocument();
  });

  test('unchecking makes the song private, checking suggests it', () => {
    const { onSetCatalogSuggestion } = renderWithSuggestion({ catalogSuggestion: 'suggested' });
    fireEvent.click(box());
    expect(onSetCatalogSuggestion).toHaveBeenLastCalledWith('private');
  });

  test('a private song is unchecked; checking suggests it', () => {
    const { onSetCatalogSuggestion } = renderWithSuggestion({ catalogSuggestion: 'private' });
    expect(box()).not.toBeChecked();
    fireEvent.click(box());
    expect(onSetCatalogSuggestion).toHaveBeenLastCalledWith('suggested');
  });

  test('a rejected song shows the box checked (the owner is not told)', () => {
    renderWithSuggestion({ catalogSuggestion: 'rejected' });
    expect(box()).toBeChecked();
  });

  test('a song linked to the Catalog has no checkbox', () => {
    renderWithSuggestion({ catalogSuggestion: 'private', sourceCatalogUid: 'cat-1' });
    expect(screen.queryByRole('checkbox', { name: 'Suggest this song for the Catalog' })).not.toBeInTheDocument();
  });
});

// #334, review #313: a chip's ✕ removes the value and puts it back in the list, for Genres and
// for Languages. The form is driven like the Songs page does: the toggles update the form.
function StatefulForm({ genre, language }: { genre: string[]; language: string[] }) {
  const [form, setForm] = React.useState({ ...baseForm, genre, language } as CreateSongDTO);
  const toggle = (key: 'genre' | 'language') => (value: string) => setForm(f => {
    const list = (f[key] as string[] | undefined) ?? [];
    return { ...f, [key]: list.includes(value) ? list.filter(v => v !== value) : [...list, value] };
  });
  return (
    <SongForm
      mode="add" form={form} loading={false}
      onChange={jest.fn()} onSetDurationSeconds={jest.fn()}
      onToggleGenre={toggle('genre')} onToggleLanguage={toggle('language')}
      onChangeInstruments={jest.fn()} onSetTechniques={jest.fn()} onSetMyInstrumentUid={jest.fn()}
      onToggleTechnique={jest.fn()} onSubmit={jest.fn()}
    />
  );
}

test.each([
  ['genre', 'Blues', 'blu'],
  ['language', 'French', 'fren'],
] as const)('%s chip: ✕ removes the value and puts it back in the list', async (field, value, typed) => {
  render(<StatefulForm genre={field === 'genre' ? [value] : []} language={field === 'language' ? [value] : []} />);
  openDetails();
  const input = screen.getByPlaceholderText(`Search or select a ${field}`);
  await focusField(input);
  await typeIn(input, typed);
  expect(screen.queryByRole('option', { name: value })).not.toBeInTheDocument();

  await act(async () => { fireEvent.click(screen.getByRole('button', { name: new RegExp(`Remove ${value}`, 'i') })); });
  expect(screen.queryByRole('button', { name: new RegExp(`Remove ${value}`, 'i') })).not.toBeInTheDocument();
  await focusField(input);
  await typeIn(input, typed);
  expect(screen.getByRole('option', { name: value })).toBeInTheDocument();
});

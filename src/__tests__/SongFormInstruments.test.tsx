import { render, screen, fireEvent, within } from '@testing-library/react';
import SongFormInstruments from '../components/SongFormInstruments';
import { instrumentTechniquesMap, instrumentTuningsMap } from '../constants/instrumentTypes';
import { chooseOption } from '../test/chooseOption';

const baseProps = {
  currentInstruments: ['Guitar'],
  capo: null,
  instrumentDifficulty: {},
  instrumentTuning: {},
  currentTechniques: [],
  instrumentLinks: {},
  myInstrumentUid: undefined,
  onChangeInstruments: jest.fn(),
  onSetInstrumentDifficulty: jest.fn(),
  onSetInstrumentTuning: jest.fn(),
  onToggleTechnique: jest.fn(),
  onSetInstrumentLinksForInstrument: jest.fn(),
  onSetMyInstrumentUid: jest.fn(),
  myInstruments: [],
  songPlays: [],
  formatLastPlayed: undefined,
  loading: false,
  expandedInstruments: new Set(['Guitar']),
  setExpandedInstruments: jest.fn(),
};

function renderInstrument(overrides = {}) {
  const props = { ...baseProps, ...overrides };
  render(<SongFormInstruments {...props} />);
  return props;
}

test('clicking a technique toggles callback', () => {
  const props = renderInstrument();
  const technique = instrumentTechniquesMap['Guitar'][0];
  const btn = screen.getByRole('button', { name: technique });
  expect(btn).toHaveAttribute('aria-pressed', 'false'); // #159: a toggle chip says whether it is on
  fireEvent.click(btn);
  expect(props.onToggleTechnique).toHaveBeenCalledWith(technique);
});

test('clicking difficulty star calls setter', () => {
  const props = renderInstrument();
  const star = screen.getByTitle('Difficulty 3');
  fireEvent.click(star);
  expect(props.onSetInstrumentDifficulty).toHaveBeenCalledWith('Guitar', 3);
});

// #326 — an instrument is removed from inside its opened row, after a confirmation.
test('a closed row has no "Remove Guitar" button in its header', () => {
  renderInstrument({ expandedInstruments: new Set() });
  expect(screen.getByRole('button', { name: /Guitar/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove Guitar' })).toBeNull();
});

test('the opened row ends with a small red "Remove Guitar" button that asks for confirmation', () => {
  const props = renderInstrument();
  const remove = screen.getByRole('button', { name: 'Remove Guitar' });
  expect(remove).toHaveClass('btn-danger', 'btn-sm');
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(remove);
  const dialog = screen.getByRole('dialog', { name: 'Remove Guitar?' });
  expect(dialog).toHaveTextContent('Remove Guitar from this song? Its difficulty, tuning and links will be lost.');
  expect(props.onChangeInstruments).not.toHaveBeenCalled();
});

test('confirming removes the instrument and collapses its row', () => {
  const onChangeInstruments = jest.fn();
  const setExpandedInstruments = jest.fn();
  renderInstrument({ currentInstruments: ['Guitar', 'Bass'], onChangeInstruments, setExpandedInstruments });
  fireEvent.click(screen.getByRole('button', { name: 'Remove Guitar' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
  expect(onChangeInstruments).toHaveBeenCalledWith(['Bass']);
  expect(setExpandedInstruments).toHaveBeenCalledWith(new Set());
});

test('cancelling keeps the instrument', () => {
  const onChangeInstruments = jest.fn();
  renderInstrument({ onChangeInstruments });
  fireEvent.click(screen.getByRole('button', { name: 'Remove Guitar' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(onChangeInstruments).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

// #327 (#288): the row's header keeps only "Last played"; the song's one "Mark as played" is on
// the page's title row.
test('the row header shows its last played date and no "Mark as played"', () => {
  renderInstrument({
    songPlays: [{ instrumentType: 'Guitar', playedAt: '2024-01-01T00:00:00Z' }],
    formatLastPlayed: (d: string | undefined) => `Last: ${d}`,
  });

  expect(screen.getByText(/Last:/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Mark as played/ })).toBeNull();
});

test('tuning select calls setter', async () => {
  const props = renderInstrument({
    instrumentTuning: { Guitar: '' },
  });
  await chooseOption(screen.getByRole('combobox', { name: 'Guitar tuning' }), /^DADGBE/);
  expect(props.onSetInstrumentTuning).toHaveBeenCalledWith('Guitar', 'DADGBE');
});

// #303 — the tuning and "my instrument" menus are on the Select brick.
test('"Standard (EADGBE)" is a real choice: choosing it resets the tuning', async () => {
  const props = renderInstrument({ instrumentTuning: { Guitar: 'DADGBE' } });
  const menu = screen.getByRole('combobox', { name: 'Guitar tuning' });
  await chooseOption(menu, 'Standard (EADGBE)');
  expect(props.onSetInstrumentTuning).toHaveBeenCalledWith('Guitar', null);
});

// #306 — standard tuning is offered once: no explicit "… (Standard)" entry beside the empty one.
test.each([
  ['Guitar', ['Standard (EADGBE)', 'DADGBE (Drop D)', 'EbAbDbGbBbEb (Half-step down)', 'DADGAD', 'DGDGBD (Open G)', 'Other']],
  ['Bass', ['Standard (EADG)', 'BEADG (5-string)', 'BEADGC (6-string)', 'DADG (Drop D 4-string)', 'EbAbDbGb (Half-step down 4-string)', 'BbEbAbDbGb (Half-step down 5-string)', 'Other']],
  ['Ukulele', ['Standard (GCEA)', 'DGBE (Low G)', 'Other']],
  ['Violin', ['Standard (GDAE)', 'Other']],
])('the %s tuning menu offers standard tuning once', async (instrument, expected) => {
  renderInstrument({ currentInstruments: [instrument], expandedInstruments: new Set([instrument]), instrumentTuning: {} });
  fireEvent.keyDown(screen.getByRole('combobox', { name: `${instrument} tuning` }), { key: 'Enter' });
  const options = await screen.findAllByRole('option');
  expect(options.map(o => o.textContent)).toEqual(expected);
});

// #306 — no tuning set IS standard tuning, named with the instrument's notes.
test.each([
  ['Guitar', 'Standard (EADGBE)'],
  ['Bass', 'Standard (EADG)'],
  ['Ukulele', 'Standard (GCEA)'],
  ['Violin', 'Standard (GDAE)'],
])('with no tuning set, the %s tuning menu reads "%s"', (instrument, label) => {
  renderInstrument({ currentInstruments: [instrument], expandedInstruments: new Set([instrument]), instrumentTuning: {} });
  expect(screen.getByRole('combobox', { name: `${instrument} tuning` })).toHaveTextContent(label);
});

const myGuitars = [
  { uid: 'g1', name: 'Telecaster', type: 'Guitar' },
  { uid: 'g2', name: 'Strat', type: 'Guitar' },
  { uid: 'b1', name: 'Precision', type: 'Bass' },
];

test('one of my instruments is linked by its name, among those of this type', async () => {
  const props = renderInstrument({ myInstruments: myGuitars });
  const menu = screen.getByRole('combobox', { name: 'My Guitar' });
  expect(menu).toHaveTextContent('Select one of my instruments');
  fireEvent.keyDown(menu, { key: 'Enter' });
  expect(await screen.findByRole('option', { name: 'Strat' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Precision' })).toBeNull();
  expect(screen.queryByRole('option', { name: 'No instrument of mine' })).toBeNull();
  fireEvent.click(screen.getByRole('option', { name: 'Telecaster' }));
  expect(props.onSetMyInstrumentUid).toHaveBeenCalledWith('g1');
});

test('a linked instrument of mine is shown and unlinked with "No instrument of mine"', async () => {
  const props = renderInstrument({ myInstruments: myGuitars, myInstrumentUid: 'g2' });
  const menu = screen.getByRole('combobox', { name: 'My Guitar' });
  expect(menu).toHaveTextContent('Strat');
  await chooseOption(menu, 'No instrument of mine');
  expect(props.onSetMyInstrumentUid).toHaveBeenCalledWith(undefined);
});

// #305 — two open rows each have a tuning menu: each is named after its row, so a screen reader
// (and a test) tells "Guitar tuning" from "Bass tuning"; the visible label stays "Tuning".
test("each row's menus are named after its instrument", () => {
  renderInstrument({
    currentInstruments: ['Guitar', 'Bass'],
    expandedInstruments: new Set(['Guitar', 'Bass']),
    myInstruments: [{ uid: 'g1', type: 'Guitar', name: 'Strat' }, { uid: 'b1', type: 'Bass', name: 'Jazz Bass' }],
  });
  for (const name of ['Guitar tuning', 'Bass tuning', 'My Guitar', 'My Bass']) {
    expect([name, screen.queryAllByRole('combobox', { name }).length]).toEqual([name, 1]);
  }
});

test('Bass tunings include the half-step-down 4- and 5-string options (16.2)', () => {
  const bass = instrumentTuningsMap['Bass'];
  const values = bass.map(t => t.value);
  expect(values).toContain('EbAbDbGb');
  expect(values).toContain('BbEbAbDbGb');
  // labels are user-facing (English) and disambiguate the string count
  expect(bass.find(t => t.value === 'EbAbDbGb')?.label).toBe('EbAbDbGb (Half-step down 4-string)');
  expect(bass.find(t => t.value === 'BbEbAbDbGb')?.label).toBe('BbEbAbDbGb (Half-step down 5-string)');
  // placed after Drop D, before Other (standards → altered → Other)
  expect(values.indexOf('EbAbDbGb')).toBeGreaterThan(values.indexOf('DADG'));
  expect(values.indexOf('BbEbAbDbGb')).toBeLessThan(values.indexOf('Other'));
});

test('an instrument of mine of another type reads as unlinked in this row, with nothing to clear', async () => {
  renderInstrument({ myInstruments: myGuitars, myInstrumentUid: 'b1' });
  const menu = screen.getByRole('combobox', { name: 'My Guitar' });
  expect(menu).toHaveTextContent('Select one of my instruments');
  fireEvent.keyDown(menu, { key: 'Enter' });
  expect(await screen.findByRole('option', { name: 'Telecaster' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'No instrument of mine' })).toBeNull();
});

describe('instrument links are checked (#113)', () => {
  const addLink = (url: string, label = '') => {
    if (label) fireEvent.change(screen.getByPlaceholderText('Label (optional)'), { target: { value: label } });
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), { target: { value: url } });
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }));
  };

  test('a valid link is added to the instrument', () => {
    const props = renderInstrument({ onSetInstrumentLinksForInstrument: jest.fn() });
    addLink('https://youtu.be/lesson', 'Lesson');
    expect(props.onSetInstrumentLinksForInstrument).toHaveBeenCalledWith('Guitar', [{ url: 'https://youtu.be/lesson', label: 'Lesson' }]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test.each([
    ['a javascript: link', 'javascript:alert(1)', '', /http:\/\/ or https:\/\//],
    ['an URL over 2048 characters', `https://a.example/${'x'.repeat(2031)}`, '', /at most 2048/],
    ['a label over 100 characters', 'https://a.example', 'x'.repeat(101), /at most 100/],
  ])('%s shows a message and adds nothing', (_name, url, label, message) => {
    const props = renderInstrument({ onSetInstrumentLinksForInstrument: jest.fn() });
    addLink(url, label);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(props.onSetInstrumentLinksForInstrument).not.toHaveBeenCalled();
  });

  test('the message clears as soon as the user edits the link', () => {
    renderInstrument({ onSetInstrumentLinksForInstrument: jest.fn() });
    addLink('javascript:alert(1)');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), { target: { value: 'https://youtu.be/x' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('an 11th link on one instrument is refused', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ url: `https://a.example/${i}` }));
    const props = renderInstrument({ instrumentLinks: { Guitar: ten }, onSetInstrumentLinksForInstrument: jest.fn() });
    addLink('https://a.example/11');
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 10 links/);
    expect(props.onSetInstrumentLinksForInstrument).not.toHaveBeenCalled();
  });
});

// #306 — "Standard" means nothing for an unknown instrument: Other has no tuning, like Piano.
test('an Other row has no Tuning field', () => {
  renderInstrument({ currentInstruments: ['Other'], expandedInstruments: new Set(['Other']) });
  expect(screen.queryByRole('combobox', { name: 'Other tuning' })).toBeNull();
  expect(screen.queryByText('Tuning')).toBeNull();
});

import { lastPlayedFor, sinceLabel } from './lastPlayed';

// #289 review — one reading of "when was this instrument last played": unknown (the plays didn't
// load, #242), never, or a date; shared by the instrument row and the "Mark as played" panel.
const PLAYS = [
  { instrumentType: 'Guitar', playedAt: '2026-12-01T10:00:00.000Z' },
  { instrumentType: 'Guitar', playedAt: '2026-11-01T10:00:00.000Z' },
];
const format = (iso: string | undefined) => (iso ? iso.slice(0, 10) : '-');

test('a played instrument reads its latest date', () => {
  expect(lastPlayedFor('Guitar', PLAYS, false, format)).toEqual({ kind: 'date', label: '2026-12-01' });
});

test('an instrument never played reads never; unknown plays read unknown', () => {
  expect(lastPlayedFor('Bass', PLAYS, false, format)).toEqual({ kind: 'never' });
  expect(lastPlayedFor('Guitar', PLAYS, true, format)).toEqual({ kind: 'unknown' });
});

test('in the "Mark as played" panel: "last <date>", "never", or "?"', () => {
  expect(sinceLabel({ kind: 'date', label: 'Dec 1, 2026' })).toBe('last Dec 1, 2026');
  expect(sinceLabel({ kind: 'never' })).toBe('never');
  expect(sinceLabel({ kind: 'unknown' })).toBe('?');
});

import { plural } from './plural';

// #353: the form of a counted word, by the English rule (0 is plural).
test.each([
  [0, 'songs'],
  [1, 'song'],
  [2, 'songs'],
  [12, 'songs'],
])('%i → %s (default plural adds "s")', (count, word) => {
  expect(plural(count, 'song')).toBe(word);
});

test.each([
  [1, 'entry', 'entries', 'entry'],
  [2, 'entry', 'entries', 'entries'],
  [0, 'was', 'were', 'were'],
  [1, 'was', 'were', 'was'],
  [3, 'it', 'them', 'them'],
])('%i, %s/%s → %s (a given plural is used as is)', (count, one, other, word) => {
  expect(plural(count, one, other)).toBe(word);
});

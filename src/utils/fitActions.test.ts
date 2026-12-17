import { fitActions } from './fitActions';

// #362: what fits next to the main action; the rest goes into the Actions menu.
// Two secondaries of 100 px (most important first), a 150 px primary, an 80 px Actions, 10 px gaps.
const bar = { gap: 10, primary: 150, actions: 80, secondaries: [100, 100], alwaysMenu: true };

test('everything fits', () => {
  // 150 + 100 + 100 + 80 + 3 × 10 = 460
  expect(fitActions({ ...bar, room: 460 })).toBe(2);
});

test('one leaves, then two: the last (least important) first', () => {
  expect(fitActions({ ...bar, room: 459 })).toBe(1);
  // 150 + 100 + 80 + 2 × 10 = 350
  expect(fitActions({ ...bar, room: 350 })).toBe(1);
  expect(fitActions({ ...bar, room: 349 })).toBe(0);
});

test('the primary never leaves, even with no room for anything else', () => {
  expect(fitActions({ ...bar, room: 120 })).toBe(0);
});

test('without a destructive action, Actions only shows when something left', () => {
  const noMenu = { ...bar, alwaysMenu: false };
  // all fit without the Actions button: 150 + 100 + 100 + 2 × 10 = 370
  expect(fitActions({ ...noMenu, room: 370 })).toBe(2);
  // one leaves, so Actions comes: 150 + 100 + 80 + 2 × 10 = 350
  expect(fitActions({ ...noMenu, room: 369 })).toBe(1);
});

test('no primary', () => {
  // 100 + 100 + 80 + 2 × 10 = 300
  expect(fitActions({ ...bar, primary: 0, room: 300 })).toBe(2);
  expect(fitActions({ ...bar, primary: 0, room: 299 })).toBe(1);
});

test('nothing measured yet (no layout): everything shows', () => {
  expect(fitActions({ ...bar, room: 0 })).toBe(2);
});

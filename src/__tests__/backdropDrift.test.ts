import { linesWith } from '../test/driftGuard';

// #323 (#299) drift guard: the backdrop is painted once, by the <body>, with bg-surface. The old
// alias `bg-app` (a class that no longer exists generates nothing, so the spot would be silently
// transparent) and the `APP_BACKGROUND` constant can't come back.
export const oldBackdropName = (line: string) => /(^|[\s'"`])bg-app(?=[\s'"`]|$)|\bAPP_BACKGROUND\b/.test(line);

test('the guard catches what it should (probe)', () => {
  expect(oldBackdropName('<div className="min-h-screen bg-app text-text">')).toBe(true);
  expect(oldBackdropName('<div className={`flex ${APP_BACKGROUND}`}>')).toBe(true);
  expect(oldBackdropName('<div className="min-h-screen text-text">')).toBe(false);
  expect(oldBackdropName('<span className="bg-surface">or</span>')).toBe(false);
  expect(oldBackdropName("const bgApple = 'x';")).toBe(false);
});

test('no page repaints the backdrop under an old name', () => {
  expect(linesWith(oldBackdropName)).toEqual([]);
});

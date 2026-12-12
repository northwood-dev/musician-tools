import { readFileSync } from 'fs';
import { join } from 'path';
import { linesWith, SRC } from '../test/driftGuard';

// #323 (#299) drift guard: the backdrop is painted once, by the <body>, with bg-surface. The old
// alias `bg-app` (a class that no longer exists generates nothing, so the spot would be silently
// transparent) and the `APP_BACKGROUND` constant can't come back.
export const oldBackdropName = (line: string) => /(^|[\s'"`])bg-app(?=[\s'"`;]|$)|\bAPP_BACKGROUND\b/.test(line);

test('the guard catches what it should (probe)', () => {
  expect(oldBackdropName('<div className="min-h-screen bg-app text-text">')).toBe(true);
  expect(oldBackdropName('<div className={`flex ${APP_BACKGROUND}`}>')).toBe(true);
  expect(oldBackdropName('  .intruder { @apply bg-app; }')).toBe(true);
  expect(oldBackdropName('<div className="min-h-screen text-text">')).toBe(false);
  expect(oldBackdropName('<span className="bg-surface">or</span>')).toBe(false);
  expect(oldBackdropName("const bgApple = 'x';")).toBe(false);
});

test('no page repaints the backdrop under an old name', () => {
  expect(linesWith(oldBackdropName)).toEqual([]);
});

// #299 review — the stylesheet and the Storybook config are not .ts(x) files under src/ scanned by
// linesWith: read them too (an `@apply bg-app` or a story canvas on the constant would pass).
const OTHER_FILES = [join(SRC, 'index.css'), join(SRC, '..', '.storybook', 'preview.tsx')];
test('nor do the stylesheet and the Storybook config', () => {
  const hits = OTHER_FILES.flatMap(file =>
    readFileSync(file, 'utf8').split('\n').flatMap((line, i) => (oldBackdropName(line) ? [`${file.split('/').slice(-2).join('/')}:${i + 1}`] : [])));
  expect(hits).toEqual([]);
});

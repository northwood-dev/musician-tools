import { linesWith } from '../test/driftGuard';

// #321 (#292) drift guard: the logo comes from <BrandMark>. Its gradient recipe written anywhere
// else is a copy (there were six, at four sizes, before the brick).
const OWNER = 'components/BrandMark.tsx';
export const handWrittenBrandMark = (line: string) => /\bfrom-brand-mark-from\b/.test(line);

test('the guard catches what it should (probe)', () => {
  expect(handWrittenBrandMark('<div className="w-8 h-8 rounded-full bg-linear-to-br from-brand-mark-from to-brand-mark-to">')).toBe(true);
  expect(handWrittenBrandMark('<BrandMark size="sm" />')).toBe(false);
});

test('the logo is drawn only by <BrandMark>', () => {
  expect(linesWith(handWrittenBrandMark, [OWNER])).toEqual([]);
});

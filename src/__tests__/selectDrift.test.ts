import { linesWith } from '../test/driftGuard';

// #305 drift guard: every drop-down menu is the <Select> brick (#293). A native <select> opens
// the operating system's list, which ignores the look; it would also bypass the brick's empty
// value and "No …" handling. A line that opens a <select> element is refused; the word in a
// comment ("the native <select>") is not an element.
export const opensNativeSelect = (line: string) => !/^\s*(\/\/|\*|\{\/\*)/.test(line) && /<select(\s|>|$)/.test(line);

test('the guard catches what it should (probe)', () => {
  expect(opensNativeSelect('          <select')).toBe(true);
  expect(opensNativeSelect('<select {...c} className="input-base">')).toBe(true);
  expect(opensNativeSelect('{c => <div><select {...c}><option>Guitar</option></select></div>}')).toBe(true);
  expect(opensNativeSelect('// The drop-down menu brick (#293): replaces the native <select>, whose list')).toBe(false);
  expect(opensNativeSelect('<Select {...control} value={key} />')).toBe(false);
  expect(opensNativeSelect('  const selectedRows = rows.filter(r => r.selected);')).toBe(false);
});

test('no native <select> in the app: every menu is the <Select> brick', () => {
  expect(linesWith(opensNativeSelect)).toEqual([]);
});

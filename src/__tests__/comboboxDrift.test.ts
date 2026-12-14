import { linesWith } from '../test/driftGuard';

// #313 drift guard: every type-to-filter list is the <Combobox> brick, on Ariakit (ADR 0002).
// A hand-written ARIA combobox or listbox would bring back what the brick replaced: a blur
// timer that loses clicks, a hand-tuned z-index, its own copy of the keys. Ariakit is imported
// only inside the brick. A comment that names them is not code.
const isComment = (line: string) => /^\s*(\/\/|\*|\{\/\*)/.test(line);
export const handWritesCombobox = (line: string) => !isComment(line) && (
  /role(=|: ?)["'](combobox|listbox)["']/.test(line)
  || /\blistbox-base\b/.test(line)
  || /from ['"]@ariakit\//.test(line)
);

const OWNER = 'components/Combobox.tsx';

test('the guard catches what it should (probe)', () => {
  expect(handWritesCombobox('        <div role="listbox" id={listId}>')).toBe(true);
  expect(handWritesCombobox("    role: 'combobox' as const,")).toBe(true);
  expect(handWritesCombobox('<input role="combobox" aria-expanded={open} />')).toBe(true);
  expect(handWritesCombobox('  <div className="listbox-base max-h-64">')).toBe(true);
  expect(handWritesCombobox("import * as Ariakit from '@ariakit/react';")).toBe(true);
  expect(handWritesCombobox("import { Combobox } from '@ariakit/react-components';")).toBe(true);
  expect(handWritesCombobox('// The type-to-filter brick replaces the role="combobox" inputs')).toBe(false);
  expect(handWritesCombobox('<Combobox aria-label="Entry 1" options={options} />')).toBe(false);
  expect(handWritesCombobox("expect(input).toHaveAttribute('role', 'combobox');")).toBe(false);
});

test('no hand-written combobox in the app: every type-to-filter list is the <Combobox> brick', () => {
  expect(linesWith(handWritesCombobox, [OWNER])).toEqual([]);
});

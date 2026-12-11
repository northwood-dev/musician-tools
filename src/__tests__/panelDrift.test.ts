import { linesWith } from '../test/driftGuard';

// #156 drift guard: a panel opened under a button gets its frame from <Panel>. A
// hand-written `absolute right-0 … shadow-overlay` panel frame elsewhere fails here, so the
// three copies (plus the header's own) can't come back. (shadow-lg was its shadow before #277;
// zoneDrift now refuses it everywhere, it stays here so the rule reads the same either way.)
const OWNER = 'components/Panel.tsx';

// A full-width dropdown (`left-0 right-0`: autocomplete lists) is another element.
export const handWrittenPanel = (line: string) => /\babsolute\b/.test(line) && /\bright-0\b/.test(line)
  && !/\bleft-0\b/.test(line) && /\bshadow-(lg|overlay)\b/.test(line);

test('the guard catches what it should (probe)', () => {
  expect(handWrittenPanel('<div className="absolute right-0 mt-between-sm w-64 rounded-lg border bg-surface-overlay shadow-overlay">')).toBe(true);
  expect(handWrittenPanel('<ul className="absolute top-full left-0 right-0 shadow-overlay">')).toBe(false);
  expect(handWrittenPanel('<Panel open={open} label="Columns">')).toBe(false);
});

test('no button-opened panel frame is written by hand outside <Panel>', () => {
  expect(linesWith(handWrittenPanel, [OWNER])).toEqual([]);
});

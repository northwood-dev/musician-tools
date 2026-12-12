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

// #317 (#308) — a panel's dismiss behaviour (outside press, Escape, focus back) comes from the
// <Panel> brick on Radix Popover. A hand-written document press listener (the old
// useDismissablePanel, the mobile menu's own handler) can't come back.
export const handWrittenOutsidePress = (line: string) =>
  /\.addEventListener\(\s*['"](mousedown|pointerdown|touchstart)['"]/.test(line);

test('the outside-press guard catches what it should (probe)', () => {
  expect(handWrittenOutsidePress("    document.addEventListener('mousedown', onPress);")).toBe(true);
  expect(handWrittenOutsidePress('document.addEventListener("pointerdown", onPress, true);')).toBe(true);
  expect(handWrittenOutsidePress("window.addEventListener('touchstart', close)")).toBe(true);
  expect(handWrittenOutsidePress("document.addEventListener('keydown', onKey);")).toBe(false);
  expect(handWrittenOutsidePress('<Panel open={open} onOpenChange={setOpen} trigger={button}>')).toBe(false);
});

test('no hand-written outside-press listener: a panel closes through <Panel>', () => {
  expect(linesWith(handWrittenOutsidePress)).toEqual([]);
});

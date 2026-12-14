import { linesWith } from '../test/driftGuard';

// #271 drift guards: cards come from <Card>, section titles from <SectionTitle> / <Section>
// (ADR 0001). A hand-rolled card or a hand-styled h2 / h3 fails here.
//
// A card is the raised surface with an edge and a radius or a shadow: `card-base` (the old
// recipe), or the same recomposed from tokens (bg-surface-raised + a border + rounded-lg or
// shadow-raised). What floats above the page (a dialog, a menu, a Panel, a listbox) is on
// bg-surface-overlay: another element, which this rule leaves out by construction.
// A section title is an h2 / h3 that sets its own size and weight.
const CARD_OWNERS = [
  'components/Card.tsx',
];
// The section brick, and the dialog's own title (a dialog title, not a section's).
const TITLE_OWNERS = ['components/Section.tsx', 'components/Dialog.tsx'];

export const handRolledCard = (line: string) => /\bcard-base\b/.test(line) || (
  /(^|[\s'"`:])bg-surface-raised(\/\d+)?(?=[\s'"`]|$)/.test(line)
  && /(^|[\s'"`])border(-border(-subtle|-strong)?)?(?=[\s'"`]|$)/.test(line)
  && /(^|[\s'"`])(rounded-lg|shadow-raised)(?=[\s'"`]|$)/.test(line));
export const handRolledTitle = (line: string) => /<h[23]\b/.test(line)
  && /\btext-(xs|sm|base|lg|xl|2xl)\b/.test(line) && /\bfont-(medium|semibold|bold)\b/.test(line);

test('the guards catch what they should (probe)', () => {
  expect(handRolledCard('<div className="card-base glass-effect p-4">')).toBe(true);
  expect(handRolledCard('<div className="rounded-lg border border-border-subtle bg-surface-raised p-inside-lg">')).toBe(true);
  expect(handRolledCard("const BOX = 'bg-surface-raised/90 border shadow-raised';")).toBe(true);
  expect(handRolledCard('<Card padding="lg">')).toBe(false);
  // Not a card: an overlay (Panel, Dialog, a listbox), a raised surface without an edge.
  expect(handRolledCard("cn('absolute right-0 shadow-overlay', 'rounded-lg border border-border bg-surface-overlay')")).toBe(false);
  expect(handRolledCard('<div className="h-16 w-28 rounded-lg bg-surface-raised" />')).toBe(false);
  expect(handRolledCard('<input className="bg-surface-raised border border-border-strong rounded-sm" />')).toBe(false);
  expect(handRolledTitle('<h2 className="text-lg font-semibold text-text">Email</h2>')).toBe(true);
  expect(handRolledTitle('<h3 className="font-medium text-xl">Tuning</h3>')).toBe(true);
  expect(handRolledTitle('<h2 id={id} className="text-sm font-semibold text-text">From the Catalog</h2>')).toBe(true);
  expect(handRolledTitle('<h3 className="text-xs font-medium uppercase">Filters</h3>')).toBe(true);
  expect(handRolledTitle('<SectionTitle size="sm">Email</SectionTitle>')).toBe(false);
  expect(handRolledTitle('<h2 className="sr-only">Results</h2>')).toBe(false);
});

test('no hand-rolled card outside <Card>', () => {
  expect(linesWith(handRolledCard, CARD_OWNERS)).toEqual([]);
});

test('no hand-styled section title outside <SectionTitle>', () => {
  expect(linesWith(handRolledTitle, TITLE_OWNERS)).toEqual([]);
});

// #285 — a FLAT frame: a box with an edge and a radius but no surface of its own (an outline on
// the card's own colour). It doesn't rest above anything, against the superposition rule (above =
// lighter in dark, lifted in light): a frame inside a card is a <Card tone="nested">, a table
// frame a <Card padding="none">. Dashed boxes ("add here" drop zones) are flat on purpose.
export const flatFrame = (line: string) =>
  /(^|[\s'"`])rounded-(sm|md|lg)(?=[\s'"`]|$)/.test(line)
  && /(^|[\s'"`])border(?=[\s'"`]|$)/.test(line)
  && /(^|[\s'"`])border-border(-subtle|-strong)?(?=[\s'"`]|$)/.test(line)
  && !/(^|[\s'"`:])bg-/.test(line)
  && !/\bborder-dashed\b/.test(line)
  && !/<(input|select|textarea)\b|input-base/.test(line);

test('the flat-frame guard catches what it should (probe)', () => {
  expect(flatFrame('className="border border-border rounded-md divide-y divide-border"')).toBe(true);
  expect(flatFrame('<div className="overflow-auto max-h-table-pane rounded-lg border border-border">')).toBe(true);
  expect(flatFrame('<li className="rounded-lg border border-border p-inside-md">')).toBe(true);
  expect(flatFrame('<Card tone="nested" padding="none">')).toBe(false);
  expect(flatFrame('className="rounded-lg border-2 border-dashed border-accent-border"')).toBe(false);
  expect(flatFrame('className="rounded-md border border-border bg-surface-overlay"')).toBe(false);
});

test('no flat frame: a frame rests above its card (a nested or a raised Card)', () => {
  expect(linesWith(flatFrame, CARD_OWNERS)).toEqual([]);
});

// #285 review — the list that drops under a field is one surface, `listbox-surface`: its radius
// and surface had to be changed in five files. It is the <Select> brick's list (#293, placed by
// Radix) and the <Combobox> brick's (#313, placed by Ariakit); the old `.listbox-base` went with
// the hand-written comboboxes (#338).
const word = (w: string) => new RegExp(`(^|[\\s'"\`])${w}(?=[\\s'"\`]|$)`);
export const handRolledListbox = (line: string) =>
  (word('top-full').test(line) || word('bg-surface-field').test(line)) && word('shadow-overlay').test(line);

test('the listbox guard catches what it should (probe)', () => {
  expect(handRolledListbox('className="absolute top-full left-0 right-0 mt-between-xs bg-surface-field border border-border-strong rounded-lg shadow-overlay z-50"')).toBe(true);
  expect(handRolledListbox('className="listbox-base max-h-64"')).toBe(false);
  expect(handRolledListbox("cn('absolute right-0 shadow-overlay', 'rounded-lg')")).toBe(false);
  expect(handRolledListbox('className="z-50 max-h-96 p-inside-sm rounded-lg border border-border-strong bg-surface-field shadow-overlay"')).toBe(true);
  expect(handRolledListbox('className="z-50 w-select-trigger max-h-96 p-inside-sm listbox-surface"')).toBe(false);
});

test('no hand-rolled listbox: a list under a field takes listbox-surface', () => {
  expect(linesWith(handRolledListbox, [])).toEqual([]);
});

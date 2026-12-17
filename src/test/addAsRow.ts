// #367: the line holding "Add as" and the button it sets — the closest element holding both.
// jsdom lays nothing out: the tests check the line's layout classes (a tripwire against a column
// flex stretching the button again); Chrome stays the proof of the look.
export function addAsRow(select: HTMLElement, button: HTMLElement): HTMLElement {
  let row = button.parentElement!;
  while (!row.contains(select)) row = row.parentElement!;
  return row;
}

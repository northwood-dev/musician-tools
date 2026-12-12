import { act, fireEvent } from '@testing-library/react';

// #314 — a press on an element outside a panel, the way a person makes it: after the panel has
// opened (Radix arms its outside-press listener on the next tick, so the opening click can't
// close it), then pointerdown and mousedown, as a browser sends them (Radix Popover listens to
// the first, the legacy panel hook to the second). Screen tests close a panel through this, so
// they don't depend on which event its brick listens to.
export async function pressOutside(element: Element) {
  await act(() => new Promise(resolve => setTimeout(resolve, 0)));
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
}

import { fireEvent, screen } from '@testing-library/react';

// #351 — run an action of the selection bar the way a user does, wherever it sits: the button
// when the bar shows it, else the Actions menu's item (the destructive action always is; #362
// moves what doesn't fit there). Screen tests drive the bar through this, so they never depend
// on the room the bar has.
export async function bulkAction(name: string | RegExp) {
  const button = screen.queryByRole('button', { name });
  if (button) {
    fireEvent.click(button);
    return;
  }
  // Radix's menu opens from the keyboard (or a pointer down), as a user's Enter would.
  fireEvent.keyDown(screen.getByRole('button', { name: 'Actions' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name }));
}

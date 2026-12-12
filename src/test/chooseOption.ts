import { fireEvent, screen } from '@testing-library/react';

// #293 — choose an option in a <Select> the way a keyboard user does: open the combobox, then
// pick the option by its name. Screen tests drive every menu through this, so they never depend
// on how the brick draws its list.
export async function chooseOption(combobox: HTMLElement, option: string | RegExp) {
  fireEvent.keyDown(combobox, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

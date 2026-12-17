import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Menu, type MenuItem } from './Menu';
import { pressOutside } from '../test/pressOutside';

// #351: the menu brick, on Radix DropdownMenu.
function renderMenu(groups: MenuItem[][]) {
  render(
    <>
      <Menu trigger={<button type="button">Actions</button>} groups={groups} />
      <input aria-label="Search" />
    </>,
  );
  return screen.getByRole('button', { name: 'Actions' });
}
const open = async (button: HTMLElement) => {
  fireEvent.keyDown(button, { key: 'Enter' });
  return screen.findByRole('menu');
};

test('its items by group, a separator between two groups, an empty group skipped', async () => {
  const noop = () => {};
  await open(renderMenu([[{ label: 'Clear selection', onSelect: noop }], [], [{ label: 'Delete selected', onSelect: noop, tone: 'danger' }]]));
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Clear selection', 'Delete selected']);
  expect(screen.getAllByRole('separator')).toHaveLength(1);
  expect(screen.getByRole('menuitem', { name: 'Delete selected' })).toHaveClass('text-danger');
  expect(screen.getByRole('menuitem', { name: 'Clear selection' })).toHaveClass('text-text');
});

test('choosing an item runs it and closes the menu, leaving the focus to what it opened', async () => {
  const onSelect = jest.fn();
  const button = renderMenu([[{ label: 'Set instrument', onSelect }]]);
  await open(button);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Set instrument' }));
  expect(onSelect).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  expect(button).not.toHaveFocus();
});

test('a disabled item cannot be chosen', async () => {
  const onSelect = jest.fn();
  await open(renderMenu([[{ label: 'Delete selected', onSelect, disabled: true }]]));
  const item = screen.getByRole('menuitem', { name: 'Delete selected' });
  expect(item).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(item);
  expect(onSelect).not.toHaveBeenCalled();
});

test('the arrows move between the items, skipping a disabled one', async () => {
  const noop = () => {};
  await open(renderMenu([[{ label: 'One', onSelect: noop }, { label: 'Two', onSelect: noop, disabled: true }, { label: 'Three', onSelect: noop }]]));
  await waitFor(() => expect(screen.getByRole('menuitem', { name: 'One' })).toHaveFocus());
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Three' })).toHaveFocus());
});

test('Escape closes it and gives focus back to its button', async () => {
  const button = renderMenu([[{ label: 'One', onSelect: () => {} }]]);
  const menu = await open(button);
  fireEvent.keyDown(menu, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  expect(button).toHaveFocus();
});

test('a press outside closes it', async () => {
  await open(renderMenu([[{ label: 'One', onSelect: () => {} }]]));
  await pressOutside(screen.getByRole('textbox', { name: 'Search' }));
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
});

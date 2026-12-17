import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import AddAsInstrumentSelect from './AddAsInstrumentSelect';
import type { AddAsInstrument } from '../hooks/useAddAsInstrument';
import { addAsRow } from '../test/addAsRow';

const addAs = (needsChoice: boolean): AddAsInstrument => ({
  choice: null, choose: () => {}, needsChoice, requireChoice: () => null, menuRef: createRef(),
});

// #367: with the button it sets, "Add as" and the button share a line aligned on their bottom;
// the message goes under that line (inside it, it widened the field and dropped the button under
// it the moment it showed, measured in Chrome).
test('with an action: one line, the message under it, still describing the menu', () => {
  render(<AddAsInstrumentSelect addAs={addAs(true)} className="mb-between-md" action={<button type="button">Add</button>} />);
  const select = screen.getByLabelText('Add as');
  const row = addAsRow(select, screen.getByRole('button', { name: 'Add' }));
  expect(row).toHaveClass('flex', 'flex-wrap', 'items-end');
  const message = screen.getByRole('alert');
  expect(message).toHaveTextContent('Choose an instrument first.');
  expect(row).not.toContainElement(message);
  expect(row.parentElement).toContainElement(message);
  expect(row.parentElement).toHaveClass('mb-between-md');
  expect(select).toHaveAttribute('aria-describedby', message.id);
});

test('without an action: the message stays beside the menu, inside the field (Catalog, Songlist)', () => {
  const { container } = render(<AddAsInstrumentSelect addAs={addAs(true)} className="mb-between-lg" />);
  const message = screen.getByRole('alert');
  expect(container.firstElementChild).toHaveClass('mb-between-lg');
  expect(container.firstElementChild).toContainElement(message);
  expect(container.querySelector('.items-end')).toBeNull();
});

test('no message, no empty line under the action', () => {
  const { container } = render(<AddAsInstrumentSelect addAs={addAs(false)} action={<button type="button">Add</button>} />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(container.querySelector('p')).toBeNull();
});

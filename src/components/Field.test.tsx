import { render, screen } from '@testing-library/react';
import { Field } from './Field';

// #272 — the field brick: label, control, help and error, in this order, with the help and
// the error tied to the control for assistive tech.

test('the label names the control', () => {
  render(<Field label="Display name">{c => <input {...c} className="input-base" />}</Field>);
  expect(screen.getByRole('textbox', { name: 'Display name' })).toBeInTheDocument();
});

test('a hidden label still names the control, out of sight', () => {
  render(<Field label="New email address" labelHidden>{c => <input {...c} />}</Field>);
  expect(screen.getByRole('textbox', { name: 'New email address' })).toBeInTheDocument();
  expect(screen.getByText('New email address')).toHaveClass('sr-only');
});

test('the help describes the control', () => {
  render(<Field label="New password" help="At least 10 characters.">{c => <input {...c} type="text" />}</Field>);
  expect(screen.getByRole('textbox', { name: 'New password' })).toHaveAccessibleDescription('At least 10 characters.');
});

test('an error describes the control, marks it invalid, and is announced', () => {
  render(<Field label="Duration" help="m:ss" error="Use minutes and seconds, e.g. 3:45.">{c => <input {...c} />}</Field>);
  const input = screen.getByRole('textbox', { name: 'Duration' });
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription('m:ss Use minutes and seconds, e.g. 3:45.');
  expect(screen.getByRole('alert')).toHaveTextContent('Use minutes and seconds, e.g. 3:45.');
});

test('without help or error: no description, not invalid, nothing announced', () => {
  render(<Field label="Title">{c => <input {...c} />}</Field>);
  const input = screen.getByRole('textbox', { name: 'Title' });
  expect(input).not.toHaveAttribute('aria-describedby');
  expect(input).not.toHaveAttribute('aria-invalid');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('label, control, help, error: in this order', () => {
  const { container } = render(<Field label="L" help="H" error="E">{c => <input {...c} />}</Field>);
  expect([...container.firstElementChild!.children].map(el => el.textContent || el.tagName)).toEqual(['L', 'INPUT', 'H', 'E']);
});

test('works with any control: a select, a textarea', () => {
  render(
    <>
      <Field label="Instrument">{c => <select {...c}><option>Guitar</option></select>}</Field>
      <Field label="Notes">{c => <textarea {...c} />}</Field>
    </>,
  );
  expect(screen.getByRole('combobox', { name: 'Instrument' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Notes' })).toBeInTheDocument();
});

test('the help and the error use the tokens', () => {
  render(<Field label="L" help="H" error="E">{c => <input {...c} />}</Field>);
  expect(screen.getByText('H')).toHaveClass('text-text-subtle');
  expect(screen.getByText('E')).toHaveClass('text-danger');
});

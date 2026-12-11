import { render, screen } from '@testing-library/react';
import { Field, FieldError } from './Field';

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

// Code review of #267: the small uppercase form labels (session and topic forms), the quiet
// Min / Max labels (the BPM and pitch filters) and a label beside its control ("Add as") come
// from the brick too, instead of a label styled by hand.
test('the label styles: the usual one, small caps, small', () => {
  render(
    <>
      <Field label="Usual">{c => <input {...c} />}</Field>
      <Field label="Caps" labelStyle="caps">{c => <input {...c} />}</Field>
      <Field label="Small" labelStyle="small">{c => <input {...c} />}</Field>
    </>,
  );
  expect(screen.getByText('Usual')).toHaveClass('label-base');
  expect(screen.getByText('Caps')).toHaveClass('text-xs', 'font-semibold', 'uppercase', 'tracking-wide', 'text-text-muted', 'mb-between-xs');
  expect(screen.getByText('Caps')).not.toHaveClass('label-base');
  expect(screen.getByText('Small')).toHaveClass('text-xs', 'text-text-muted', 'mb-between-sm');
  expect(screen.getByText('Small')).not.toHaveClass('label-base', 'font-semibold');
});

test('an inline field puts the label beside its control, with no margin under it', () => {
  const { container } = render(<Field label="Add as" layout="inline">{c => <select {...c} />}</Field>);
  expect(container.firstElementChild).toHaveClass('flex', 'flex-wrap', 'items-center');
  expect(container.firstElementChild).not.toHaveClass('flex-col');
  expect(screen.getByText('Add as')).toHaveClass('text-sm', 'font-medium', 'text-text-muted');
  expect(screen.getByText('Add as')).not.toHaveClass('label-base');
  expect(screen.getByRole('combobox', { name: 'Add as' })).toBeInTheDocument();
});

test('a stacked field is a column', () => {
  const { container } = render(<Field label="L">{c => <input {...c} />}</Field>);
  expect(container.firstElementChild).toHaveClass('flex', 'flex-col');
});

test('a given id is the control\'s (a page that focuses it by id)', () => {
  render(<Field label="Date" id="session-date">{c => <input {...c} />}</Field>);
  expect(screen.getByRole('textbox', { name: 'Date' })).toHaveAttribute('id', 'session-date');
});

test('an error under a composite control (several inputs and a button) is the same announced line', () => {
  render(<FieldError className="mt-between-xs">Enter a valid URL.</FieldError>);
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid URL.');
  expect(screen.getByRole('alert')).toHaveClass('text-sm', 'text-danger', 'mt-between-xs');
});

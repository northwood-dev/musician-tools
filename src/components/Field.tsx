import { useId, type ReactNode } from 'react';
import { cn } from '../utils/cn';

// The field brick (#272, ADR 0001): a label, the control, a help line and an error, in this
// order and spacing. The control is rendered by the caller (an input, a select, a textarea…)
// with the props Field hands it, which tie the label, the help and the error to it:
//   <Field label="New password" help="At least 10 characters." error={error}>
//     {control => <input {...control} type="password" className="input-base" />}
//   </Field>
// The error is an alert (announced as it appears, like FormError) and marks the control
// invalid, which input-base paints in the danger colour. `labelHidden` keeps the label for
// assistive tech only, when a section title right above already says it.
export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

export function Field({ label, labelHidden = false, help, error, className, children }: {
  label: ReactNode;
  labelHidden?: boolean;
  help?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const describedBy = [help ? helpId : null, error ? errorId : null].filter(Boolean).join(' ');
  return (
    <div className={cn('flex flex-col', className)}>
      <label htmlFor={id} className={labelHidden ? 'sr-only' : 'label-base'}>{label}</label>
      {children({ id, ...(describedBy && { 'aria-describedby': describedBy }), ...(error ? { 'aria-invalid': true } : {}) })}
      {help && <p id={helpId} className="mt-between-xs text-sm text-text-subtle">{help}</p>}
      {error && <p id={errorId} role="alert" className="mt-between-xs text-sm text-danger">{error}</p>}
    </div>
  );
}

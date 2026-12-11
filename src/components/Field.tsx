import { useId, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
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
//   labelStyle  default  the usual form label (label-base)
//               caps     small uppercase, for a dense form (a session, a topic)
//               small    small and quiet, for sub-labels under a title (a filter's Min / Max)
//   layout      stacked  the label above the control
//               inline   the label beside it, wrapping under it on a narrow screen ("Add as")
// `id` is the control's, when the page needs a stable one (to focus it); otherwise generated.
// <FieldError> is the error line alone, for a composite control (several inputs and a button)
// that has no single label to hang a Field on.
export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

type LabelStyle = 'default' | 'caps' | 'small';
type Layout = 'stacked' | 'inline';

const field = cva('flex', {
  variants: {
    layout: {
      stacked: 'flex-col',
      inline: 'flex-wrap items-center gap-x-between-md gap-y-between-xs',
    },
  },
  defaultVariants: { layout: 'stacked' },
});

// The type style comes with labelStyle; a stacked label also takes the space under it.
const fieldLabel = cva('', {
  variants: {
    labelStyle: {
      default: '',
      caps: 'text-xs font-semibold uppercase tracking-wide text-text-muted',
      small: 'text-xs text-text-muted',
    },
    layout: { stacked: '', inline: '' },
  },
  compoundVariants: [
    { labelStyle: 'default', layout: 'stacked', class: 'label-base' },
    { labelStyle: 'default', layout: 'inline', class: 'text-sm font-medium text-text-muted' },
    { labelStyle: 'caps', layout: 'stacked', class: 'mb-between-xs' },
    { labelStyle: 'small', layout: 'stacked', class: 'mb-between-sm' },
  ],
  defaultVariants: { labelStyle: 'default', layout: 'stacked' },
});

export function FieldError({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return <p id={id} role="alert" className={cn('text-sm text-danger', className)}>{children}</p>;
}

export function Field({ label, labelHidden = false, labelStyle = 'default', layout = 'stacked', id: givenId, help, error, className, children }: {
  label: ReactNode;
  labelHidden?: boolean;
  labelStyle?: LabelStyle;
  layout?: Layout;
  id?: string;
  help?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const describedBy = [help ? helpId : null, error ? errorId : null].filter(Boolean).join(' ');
  return (
    <div className={cn(field({ layout }), className)}>
      <label htmlFor={id} className={labelHidden ? 'sr-only' : fieldLabel({ labelStyle, layout })}>{label}</label>
      {children({ id, ...(describedBy && { 'aria-describedby': describedBy }), ...(error ? { 'aria-invalid': true } : {}) })}
      {help && <p id={helpId} className="mt-between-xs text-sm text-text-subtle">{help}</p>}
      {error && <FieldError id={errorId} className="mt-between-xs">{error}</FieldError>}
    </div>
  );
}

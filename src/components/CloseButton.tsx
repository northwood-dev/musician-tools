import type { MouseEvent } from 'react';
import { cn } from '../utils/cn';

// The ✕ of the button block (#154): close a panel, dismiss a message, clear a field,
// remove an item. `label` is REQUIRED — it is the accessible name and the tooltip — so no
// ✕ can ship as an unnamed "✕ button" again (three did before). A 36px target (a small button's
// height, #287) with a visible keyboard focus. `tone="inherit"` takes the surrounding text colour (inside a
// coloured Notice); the default is a quiet grey. Position it with `className`.
// The icon-button recipe the ✕ uses, shared with the other small icon buttons (the ⋮⋮
// drag handle of the Songlist sidebar, #185): 36px target (#287), visible keyboard focus.
export const ICON_BUTTON = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm motion-safe:transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-current disabled:opacity-50 disabled:cursor-not-allowed';
export const ICON_BUTTON_QUIET = 'text-text-subtle hover:text-text hover:bg-surface-hover';
// A raised round control, for an icon button that stands alone as a control rather than inside a
// row: the header's menu, theme and account buttons, the Songlist sidebar's » / « toggles (#287).
export const ICON_BUTTON_RAISED = 'bg-control text-text ring-1 ring-border-rest shadow-rest hover:bg-control-hover';

export function CloseButton({
  label,
  onClick,
  disabled,
  tone = 'quiet',
  className = '',
}: {
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  tone?: 'quiet' | 'inherit';
  className?: string;
}) {
  // The type makes the label required; this refuses an empty one too.
  if (!label.trim()) throw new Error('CloseButton needs a label: it is the button\'s accessible name.');
  const colour = tone === 'inherit'
    ? 'opacity-70 hover:opacity-100 focus-visible:opacity-100'
    : ICON_BUTTON_QUIET;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(ICON_BUTTON, colour, className)}
    >
      <span aria-hidden="true">✕</span>
    </button>
  );
}

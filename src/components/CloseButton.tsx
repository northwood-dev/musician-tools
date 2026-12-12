import type { MouseEvent } from 'react';
import { cn } from '../utils/cn';
import { ICON_BUTTON, ICON_BUTTON_QUIET } from './iconButton';

// The ✕ of the button block (#154): close a panel, dismiss a message, clear a field,
// remove an item. `label` is REQUIRED — it is the accessible name and the tooltip — so no
// ✕ can ship as an unnamed "✕ button" again (three did before). An icon button (iconButton.ts:
// 36 px round, visible keyboard focus). `tone="inherit"` takes the surrounding text colour (inside
// a coloured Notice); the default is quiet. Position it with `className`.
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

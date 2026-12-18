import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { CloseButton } from './CloseButton';
import { defaultAnnounce } from './noticeAnnounce';

// The message block of the design pass (#141, #153): one recipe per tone, from the status
// tokens (light and dark come with them), instead of the red / amber / green / grey boxes copied by hand page by page.
//
//   error   red        announced at once (alert)
//   warning amber      announced politely (status)
//   info    grey       announced politely (status)
//   success green      announced politely (status)
//
// `announce` overrides the default when a site needs it: a failed batch recap is amber
// but an alert; content that is part of the page from the start (an invalid reset link,
// a "newer version" hint) is not announced at all ("none").
//
// A notice whose role changes in place is not reliably re-announced: when the tone or
// the announcement can change, the caller remounts it with a `key` (as BulkRecap's callers
// and FormError do).
//
// `variant="strip"` is the full-width bar under the header (verify-email banner); the
// default is a box. `action` sits on the right of the message (e.g. a Refresh button);
// `onDismiss` adds a ✕ that always has a name; `bodyClassName` lays out the message part
// (e.g. `space-y-between-sm` for a title and a paragraph).
export type NoticeTone = 'error' | 'warning' | 'info' | 'success';

const TONE: Record<NoticeTone, string> = {
  error: 'border-danger-soft-border bg-danger-soft text-danger-soft-text',
  warning: 'border-warning-soft-border bg-warning-soft text-warning-soft-text',
  // Grey, not the sky info colour: a neutral box on the neutral tokens.
  info: 'border-border bg-surface-muted text-text-muted',
  success: 'border-success-soft-border bg-success-soft text-success-soft-text',
};

const SHAPE = {
  box: 'rounded-lg border px-inside-lg py-inside-md',
  strip: 'border-b',
};

export function Notice({
  tone,
  children,
  announce = defaultAnnounce(tone),
  label,
  onDismiss,
  dismissLabel = 'Dismiss',
  action,
  variant = 'box',
  className = '',
  bodyClassName = '',
}: {
  tone: NoticeTone;
  children: ReactNode;
  announce?: 'alert' | 'status' | 'none';
  /** Accessible name of the region, when several live regions share a page. */
  label?: string;
  onDismiss?: () => void;
  dismissLabel?: string;
  action?: ReactNode;
  variant?: 'box' | 'strip';
  className?: string;
  bodyClassName?: string;
}) {
  const body = (
    <>
      {/* #352: next to the ✕ (a 36 px round pulled in by 4 px each side), the first line sits
          at the ✕'s centre, not 4 px above it. Multi-line messages keep their top alignment. */}
      <div className={cn('min-w-0 flex-1', onDismiss && !action && variant === 'box' && 'py-inside-xs', bodyClassName)}>{children}</div>
      {action && <div className="shrink-0">{action}</div>}
      {onDismiss && <CloseButton label={dismissLabel} onClick={onDismiss} tone="inherit" className="-my-between-xs" />}
    </>
  );
  return (
    <div
      role={announce === 'none' ? undefined : announce}
      aria-label={label}
      className={cn(SHAPE[variant], TONE[tone], 'text-sm', className)}
    >
      {variant === 'strip' ? (
        <div className="max-w-7xl mx-auto px-inside-lg py-inside-sm flex flex-wrap items-center gap-x-between-md gap-y-between-xs">{body}</div>
      ) : (
        // Centred next to an action button; top-aligned otherwise, for multi-line messages.
        <div className={cn('flex flex-wrap justify-between gap-between-md', action ? 'items-center' : 'items-start')}>{body}</div>
      )}
    </div>
  );
}

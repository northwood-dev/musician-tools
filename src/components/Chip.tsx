import type { ReactNode, Ref } from 'react';
import { cn } from '../utils/cn';
import { pastelFor } from '../utils/pastel';

// The chip block of the design pass (#141, #159): one shape for genres, languages,
// playlists, aliases, links and tags, instead of the brand / grey / amber pills copied by
// hand. Four uses:
//   <RemovableChip>  a selected value; clicking the chip removes it. Its name is
//                    "Remove {label}" (it used to read "Rock ✕"); the ✕ is decorative.
//   <ToggleChip>     a filter or option that is on or off (aria-pressed).
//   <Chip>           a static chip holding other content (a link and its own ✕ button).
//   <Tag>            a small static label (e.g. "Draft").
//   <CountBadge>     a small count on a button or link (e.g. Suggestions waiting). Decorative:
//                    the control's own name carries the number for screen readers.
const SHAPE = 'inline-flex max-w-full items-center gap-between-sm rounded-full px-inside-md py-inside-xs text-sm motion-safe:transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const ON = 'bg-accent text-text-on-accent hover:bg-accent-hover';

// #284 — an active FILTER chip is pastel, its colour from its value (utils/pastel). Only filters
// pass `pastel`; a song's own values (genres, languages, techniques) keep the accent.
const onStyle = (pastel?: string) => (pastel ? cn(pastelFor(pastel), 'text-text-on-pastel hover:brightness-95') : ON);
// Off, a toggle chip is a resting control (#285): the control surface, a ring (not a border, so
// on and off chips are the same size) and a small shadow.
const OFF = 'bg-control ring-1 ring-border-nested shadow-nested text-text-muted hover:bg-control-hover';
const NEUTRAL = 'bg-surface-muted text-text-muted';

export function RemovableChip({
  label,
  onRemove,
  disabled,
  title,
  ariaLabel,
  dimmed,
  busy,
  ref,
  pastel,
}: {
  label: string;
  onRemove: () => void;
  disabled?: boolean;
  title?: string;
  /** Overrides "Remove {label}" when the chip means something else (e.g. "click to keep"). */
  ariaLabel?: string;
  /** Faded: the value is on its way out (a playlist being removed). */
  dimmed?: boolean;
  /** A slow request is running: a small spinner shows, and the chip says so (aria-busy). */
  busy?: boolean;
  /** Lets a list move focus to a given chip (#195). */
  ref?: Ref<HTMLButtonElement>;
  /** A filter chip: the value whose pastel it takes (#284). */
  pastel?: string;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(SHAPE, onStyle(pastel), dimmed && 'opacity-50')}
      onClick={onRemove}
      disabled={disabled}
      title={title ?? label}
      aria-label={ariaLabel ?? `Remove ${label}`}
      aria-busy={busy || undefined}
    >
      <span className="truncate">{label}</span>
      {busy && <span aria-hidden="true" className="h-3 w-3 rounded-full border-2 border-text-on-accent/40 border-t-text-on-accent motion-safe:animate-spin" />}
      <span aria-hidden="true">✕</span>
    </button>
  );
}

export function ToggleChip({ pressed, onToggle, disabled, title, pastel, children }: {
  pressed: boolean;
  onToggle: () => void;
  disabled?: boolean;
  title?: string;
  /** A filter chip: the value whose pastel it takes when on (#284). */
  pastel?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={pressed} className={cn(SHAPE, pressed ? onStyle(pastel) : OFF)} onClick={onToggle} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function Chip({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={cn(SHAPE, NEUTRAL, className)}>{children}</span>;
}

export function Tag({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span className="inline-flex items-center rounded-full px-inside-sm py-inside-xs text-xs font-medium bg-warning-soft text-warning-soft-text" title={title}>
      {children}
    </span>
  );
}

export function CountBadge({ count }: { count: number }) {
  return (
    <span aria-hidden="true" className="ml-between-sm inline-flex min-w-5 items-center justify-center rounded-full bg-accent-control px-inside-sm text-xs font-semibold text-text-on-accent-control">
      {count}
    </span>
  );
}

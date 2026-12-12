import { useId, type ReactNode } from 'react';
import { cn } from '../utils/cn';

// The collapsible-header block of the design pass (#141, #180, #182): one header for every
// section that folds (the Songlist sidebar sections, the song form's Details and instrument
// headers). The header is a button named by its title, with aria-expanded / aria-controls;
// the arrow sits on the left, before the title (#289): a drawn triangle pointing right when
// closed, rotated to point down when open (animated only under motion-safe). `aside` puts extra controls on the right, outside the header button
// (a button can't hold buttons); `lead` puts one on the left of the title (the Songlist
// sidebar's ⋮⋮ drag handle, #185). The body keeps its context's style (`bodyClassName`), and
// is only rendered while open. Controlled by the caller (open + onToggle).
export function Disclosure({
  title,
  open,
  onToggle,
  aside,
  lead,
  className,
  bodyClassName,
  children,
}: {
  title: ReactNode;
  open: boolean;
  onToggle: () => void;
  aside?: ReactNode;
  lead?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  const bodyId = useId();
  return (
    <div className={className}>
      {/* The row lights up when its title or arrow is hovered, not its `aside` controls. */}
      <div className={cn('flex items-center h-11 text-sm font-semibold text-text has-[>[data-toggle]:hover]:bg-surface-hover motion-safe:transition-colors', open ? 'rounded-t-lg' : 'rounded-lg')}>
        {lead && <div className="flex items-center pl-inside-lg font-normal">{lead}</div>}
        {/* The arrow before the title (#289): what opens the row reads first; the row's own
            controls (aside) stay on the right. */}
        <span
          data-toggle
          onClick={onToggle}
          className={cn('self-stretch flex items-center cursor-pointer select-none', lead ? 'pl-inside-xs' : 'pl-inside-lg')}
        >
          <DisclosureArrow open={open} />
        </span>
        <button
          type="button"
          data-toggle
          className="flex-1 self-stretch flex items-center text-left pl-inside-sm pr-inside-lg"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={onToggle}
        >
          {title}
        </button>
        {aside && <div className="flex items-center gap-between-sm pr-inside-lg font-normal">{aside}</div>}
      </div>
      {open && (
        <div id={bodyId} className={bodyClassName}>
          {children}
        </div>
      )}
    </div>
  );
}

// The one arrow of every collapsible header: a small triangle pointing right when closed, rotated
// to point down when open (animated only under motion-safe). Drawn in SVG, centred on the row: the
// ▸ glyph sat low in its line box, which showed once the arrow moved next to the title (#289).
// Exported for the mobile "Filters" button, whose region (the whole sidebar) lives elsewhere in
// the page.
export function DisclosureArrow({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 10 10"
      className={cn('h-2.5 w-2.5 shrink-0 text-text-subtle motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out', open && 'rotate-90')}
      fill="currentColor"
    >
      <path d="M3 1.5 L8.5 5 L3 8.5 Z" />
    </svg>
  );
}

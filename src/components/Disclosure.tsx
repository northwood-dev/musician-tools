import { useId, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Chevron } from './Chevron';

// The collapsible-header block of the design pass (#141, #180, #182): one header for every
// section that folds (the Songlist sidebar sections, the song form's Details and instrument
// headers). The header is a button named by its title, with aria-expanded / aria-controls;
// the arrow sits on the left, before the title (#289): the chevron, pointing right when closed,
// down when open (animated only under motion-safe). `aside` puts extra controls on the right,
// outside the header button (a button can't hold buttons); `lead` puts one on the left of the
// title (the Songlist sidebar's ⋮⋮ drag handle, #185). The body keeps its context's style
// (`bodyClassName`), and is only rendered while open. Controlled by the caller (open + onToggle).
// `folded` shows the header alone, its title as plain text: no arrow, no toggle, no body, whatever
// `open` says (the Songlist sidebar's "Customize filters" mode, #341), so leaving it finds every
// section as it was; its header grows with a title on two lines (a waiting reason, #343).
export function Disclosure({
  title,
  open,
  onToggle,
  aside,
  lead,
  className,
  bodyClassName,
  folded = false,
  children,
}: {
  title: ReactNode;
  open: boolean;
  onToggle: () => void;
  aside?: ReactNode;
  lead?: ReactNode;
  className?: string;
  bodyClassName?: string;
  folded?: boolean;
  children: ReactNode;
}) {
  const bodyId = useId();
  const shown = open && !folded;
  return (
    <div className={className}>
      {/* The row lights up when its title or arrow is hovered, not its `aside` controls. */}
      <div className={cn('flex items-center text-sm font-semibold text-text has-[>[data-toggle]:hover]:bg-surface-hover motion-safe:transition-colors', shown ? 'rounded-t-lg' : 'rounded-lg', folded ? 'min-h-11 py-inside-xs' : 'h-11')}>
        {lead && <div className="flex items-center pl-inside-lg font-normal">{lead}</div>}
        {folded ? (
          <span className={cn('flex-1 pr-inside-lg', lead ? 'pl-inside-xs' : 'pl-inside-lg')}>{title}</span>
        ) : (<>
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
        </>)}
        {aside && <div className="flex items-center gap-between-sm pr-inside-lg font-normal">{aside}</div>}
      </div>
      {shown && (
        <div id={bodyId} className={bodyClassName}>
          {children}
        </div>
      )}
    </div>
  );
}

// The arrow of every collapsible header: the app's chevron (the drop-down menus' and the sort's),
// pointing right when closed, turning to point down when open (animated only under motion-safe).
// Exported for the mobile "Filters" button, whose region (the whole sidebar) lives elsewhere in
// the page.
export function DisclosureArrow({ open }: { open: boolean }) {
  return (
    <Chevron
      direction={open ? 'down' : 'right'}
      className="h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
    />
  );
}

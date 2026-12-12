import { useRef, type ReactElement, type ReactNode, type RefObject } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { CloseButton } from './CloseButton';
import { cn } from '../utils/cn';

// The panel block of the design pass (#141, #156): the frame of the panels that open under
// a button (Set instrument, Add to playlist, Add to collection, the header account panel).
// It works with the shared hook (#38, #145): pass the hook's result as `panel`, so the
// frame carries the ref and the press handler the hook watches for outside presses, and the id the button's
// aria-controls points to. A disclosure, not an ARIA menu: no menu roles.
//   size md  the bulk-action panels (title row + ✕, form inside)
//   size sm  the header account panel, "+ Add filter" (a short list of links or choices)
// `title` adds the title row with a ✕ named "Close" (`onClose`, `closeDisabled` while a
// request runs).
const SIZE = {
  md: 'w-72 p-inside-md z-20',
  sm: 'w-44 py-inside-xs z-50',
};
// The same sizes without their width, for a panel as wide as its button (`width="trigger"`).
const SIZE_NO_WIDTH = {
  md: 'p-inside-md',
  sm: 'py-inside-xs',
};

// A title row always comes with its ✕: `title` and `onClose` are given together or not
// at all (the type refuses one without the other).
type TitleRow =
  | { title: ReactNode; onClose: () => void; closeDisabled?: boolean }
  | { title?: undefined; onClose?: undefined; closeDisabled?: undefined };

// The frame, shared by both mechanisms while they coexist (#314 → #317).
function Frame({ title, onClose, closeDisabled, children }: { children: ReactNode } & TitleRow) {
  return (
    <>
      {title && (
        <div className="mb-between-sm flex items-center justify-between">
          <p className="text-sm text-text-muted">{title}</p>
          <CloseButton label="Close" onClick={onClose} disabled={closeDisabled} className="-my-between-xs" />
        </div>
      )}
      {children}
    </>
  );
}

// #314 (#308): the panel on Radix Popover. The brick owns its button (`trigger`, a <button>
// element it wires: aria-expanded, aria-controls) and the behaviour of the open state: an
// outside press and Escape close it and focus goes back to the button; a layer opened from
// inside (a <Select>'s list) is still inside; it opens under the button, at its end, portalled
// above the page and kept on screen. The caller keeps `open` / `onOpenChange`. `blocked`
// mirrors a disabled ✕: while a request runs, only the request closes it.
// Radix gives the content role="dialog" (a non-modal popover dialog); never a menu (#145).
type PopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  blocked?: boolean;
  size?: 'md' | 'sm';
  /** `trigger`: as wide as its button, like a <Select>'s list (the sidebar's full-width
   *  "+ Add filter"); otherwise the size's width. */
  width?: 'trigger';
  children: ReactNode;
} & TitleRow;

// The legacy mechanism: the caller's useDismissablePanel hook (gone in #317).
type LegacyProps = {
  panel: { panelRef: RefObject<HTMLDivElement | null>; panelId: string; onPanelMouseDown: () => void };
  size?: 'md' | 'sm';
  /** Opens in the flow, full width, instead of floating: for a container that clips
   *  overflow (the Songlist sidebar, #198). No caller since #315: the portalled popover
   *  isn't clipped; gone with the legacy mechanism in #317. */
  inline?: boolean;
  children: ReactNode;
} & TitleRow;

export function Panel(props: PopoverProps | LegacyProps) {
  if ('trigger' in props) return <PopoverPanel {...props} />;
  const { panel, size = 'md', inline = false, children, ...titleRow } = props;
  return (
    <div
      ref={panel.panelRef}
      id={panel.panelId}
      onMouseDown={panel.onPanelMouseDown}
      className={cn(inline ? 'relative mt-between-sm w-full py-inside-xs' : ['absolute right-0 mt-between-sm shadow-overlay', SIZE[size]], 'rounded-lg border border-border bg-surface-overlay')}
    >
      <Frame {...titleRow}>{children}</Frame>
    </div>
  );
}

function PopoverPanel({ open, onOpenChange, trigger, blocked = false, size = 'md', width, children, ...titleRow }: PopoverProps) {
  const keepOpen = (event: Event) => { if (blocked) event.preventDefault(); };
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Popover.Root open={open} onOpenChange={next => { if (next || !blocked) onOpenChange(next); }}>
      {/* A disclosure button (#149): aria-expanded and aria-controls, no aria-haspopup (Radix's
          trigger would say "dialog"). */}
      <Popover.Trigger asChild aria-haspopup={undefined}>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          // The gap under the button: between-sm (0.5rem), as the legacy panel's mt-between-sm;
          // Radix takes it in pixels.
          sideOffset={8}
          collisionPadding={8}
          ref={contentRef}
          // Focus lands on the panel itself, not its first control (the ✕), so a mouse user sees
          // no focus ring there; Tab then reaches the ✕ and the controls. It must move into the
          // panel: drawn at the end of the page, Tab from the button would never reach it.
          onOpenAutoFocus={event => { event.preventDefault(); contentRef.current?.focus(); }}
          onEscapeKeyDown={keepOpen}
          onInteractOutside={keepOpen}
          className={cn('shadow-overlay rounded-lg border border-border bg-surface-overlay outline-hidden', width === 'trigger' ? [SIZE_NO_WIDTH[size], 'w-popover-trigger'] : SIZE[size], 'z-50')}
        >
          <Frame {...titleRow}>{children}</Frame>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

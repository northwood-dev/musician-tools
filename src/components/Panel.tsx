import { useRef, type ReactElement, type ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { CloseButton } from './CloseButton';
import { cn } from '../utils/cn';

// The panel block (#141, #156): the panels that open under a button (Set instrument, Add to
// playlist, + Add filter, Add to collection, the header's account menu). Its behaviour comes
// from Radix Popover (#308, #314): the brick owns its button (`trigger`, a <button> it wires
// with aria-expanded and aria-controls) and the open state's behaviour. An outside press and
// Escape close it and focus goes back to the button; a layer opened from inside (a <Select>'s
// list) is still inside; it opens under the button, at its end, portalled above the page (no
// container clips it, no glass-effect trap) and kept on screen. The caller keeps `open` /
// `onOpenChange`; `blocked` mirrors a disabled ✕: while a request runs, only the request
// closes it. A disclosure, never an ARIA menu (#145): Radix gives the content role="dialog"
// (a non-modal popover), the button no aria-haspopup (#149).
//   size md  the bulk-action panels (title row + ✕, form inside)
//   size sm  the header account menu, "+ Add filter" (a short list of links or choices)
// `title` adds the title row with a ✕ named "Close" (`onClose`, `closeDisabled` while a
// request runs). `width="trigger"` makes it as wide as its button.
const SIZE = {
  md: 'w-72 p-inside-md',
  sm: 'w-44 py-inside-xs',
};
// The same sizes without their width, for a panel as wide as its button.
const SIZE_NO_WIDTH = {
  md: 'p-inside-md',
  sm: 'py-inside-xs',
};

// A title row always comes with its ✕: `title` and `onClose` are given together or not
// at all (the type refuses one without the other).
type TitleRow =
  | { title: ReactNode; onClose: () => void; closeDisabled?: boolean }
  | { title?: undefined; onClose?: undefined; closeDisabled?: undefined };

// The title row (with its ✕) and the content.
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

type PanelProps = {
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

export function Panel({ open, onOpenChange, trigger, blocked = false, size = 'md', width, children, ...titleRow }: PanelProps) {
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

import { useRef, type ReactElement, type ReactNode, type RefObject } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { CloseButton } from './CloseButton';
import { cn } from '../utils/cn';

// The panel block (#141, #156): the panels that open under a button (Set instrument, Add to
// playlist, Add to collection, the header's account menu). Its behaviour comes
// from Radix Popover (#308, #314): the brick owns its button (`trigger`, a <button> it wires
// with aria-expanded and aria-controls) and the open state's behaviour. An outside press and
// Escape close it and focus goes back to the button; a layer opened from inside (a <Select>'s
// list) is still inside; it opens under the button, at its end, portalled above the page (no
// container clips it, no glass-effect trap) and kept on screen. The caller keeps `open` /
// `onOpenChange`; `blocked` mirrors a disabled ✕: while a request runs, only the request
// closes it. A disclosure, never an ARIA menu (#145): Radix gives the content role="dialog"
// (a non-modal popover), the button no aria-haspopup (#149).
//   size md  the bulk-action panels (title row + ✕, form inside)
//   size sm  the header account menu (a short list of links or choices)
// `title` adds the title row with a ✕ named "Close" (`onClose`, `closeDisabled` while a
// request runs).
// A size is a width and a padding.
const WIDTH = { md: 'w-72', sm: 'w-44' } as const;
const PADDING = { md: 'p-inside-md', sm: 'p-inside-xs' } as const;

// The gap between a button and its panel, and the margin a panel keeps from the screen's edge:
// between-sm (0.5rem). Radix takes them in pixels.
export const BETWEEN_SM_PX = 8;

// A choice in a panel's list ("Mark as played"'s instruments): one recipe.
// A pill, like a <Select>'s options, so its hover follows the panel's rounded corners.
export const PANEL_ITEM = 'block w-full text-left rounded-full px-inside-lg py-inside-sm text-sm text-text-muted hover:bg-surface-hover hover:text-accent-text motion-safe:transition-colors';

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
  // Where it opens: under its button (default), or above it when the button sits at the bottom
  // of the screen (#351: the selection bar).
  side?: 'bottom' | 'top';
  // Another element to open against, its button not shown (#351: an action moved into the
  // selection bar's Actions menu opens its panel at the Actions button). Focus goes back to it
  // as it would to the button: on Escape or a ✕, not after a press outside (that press placed it).
  anchor?: RefObject<HTMLElement | null>;
  children: ReactNode;
} & TitleRow;

// What every panel's button and content share (#308):
// - a disclosure button (#149): aria-expanded and aria-controls, no aria-haspopup (Radix's
//   trigger would say "dialog");
// - focus lands on the panel itself, not its first control (a ✕), so a mouse user sees no focus
//   ring there; Tab then reaches the controls. It must move into the panel: drawn at the end of
//   the page, Tab from the button would never reach it.
function DisclosureTrigger({ children }: { children: ReactElement }) {
  return <Popover.Trigger asChild aria-haspopup={undefined}>{children}</Popover.Trigger>;
}
function useFocusSelfOnOpen() {
  const ref = useRef<HTMLDivElement>(null);
  const onOpenAutoFocus = (event: Event) => { event.preventDefault(); ref.current?.focus(); };
  return { ref, onOpenAutoFocus };
}

export function Panel({ open, onOpenChange, trigger, blocked = false, size = 'md', side = 'bottom', anchor, children, ...titleRow }: PanelProps) {
  const keepOpen = (event: Event) => { if (blocked) event.preventDefault(); };
  const focusSelf = useFocusSelfOnOpen();
  const closedOutside = useRef(false);
  // #360: Escape closes the innermost first. In a field whose list is open (a <Combobox> in the
  // panel), it closes that list and leaves the panel, with what was picked in it, open: Radix
  // hears the key on the document before the field does, while the list still reads as open.
  const onEscapeKeyDown = (event: KeyboardEvent) => {
    keepOpen(event);
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.getAttribute('role') === 'combobox' && target.getAttribute('aria-expanded') === 'true') event.preventDefault();
  };
  const onInteractOutside = (event: Event) => { keepOpen(event); if (!event.defaultPrevented) closedOutside.current = true; };
  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (!closedOutside.current) anchor?.current?.focus();
    closedOutside.current = false;
  };
  return (
    <Popover.Root open={open} onOpenChange={next => { if (next || !blocked) onOpenChange(next); }}>
      {anchor
        ? <Popover.Anchor virtualRef={anchor as RefObject<HTMLElement>} />
        : <DisclosureTrigger>{trigger}</DisclosureTrigger>}
      <Popover.Portal>
        <Popover.Content
          side={side}
          align="end"
          sideOffset={BETWEEN_SM_PX}
          collisionPadding={BETWEEN_SM_PX}
          {...focusSelf}
          onEscapeKeyDown={onEscapeKeyDown}
          onInteractOutside={anchor ? onInteractOutside : keepOpen}
          onCloseAutoFocus={anchor ? onCloseAutoFocus : undefined}
          className={cn('shadow-overlay rounded-lg border border-border bg-surface-overlay outline-hidden z-50', WIDTH[size], PADDING[size])}
        >
          <Frame {...titleRow}>{children}</Frame>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// The sheet (#316): a panel anchored to a whole bar rather than to its button, as wide as the bar
// and right under it: the header's mobile menu ☰. Same behaviour as <Panel> (outside press,
// Escape, focus on the sheet then back to the button, a disclosure), but its button sits inside
// the bar it hangs from, so it comes in parts:
//   <PanelSheet open onOpenChange>
//     <PanelSheet.Anchor><header>… <PanelSheet.Trigger><button/></PanelSheet.Trigger> …</header></PanelSheet.Anchor>
//     <PanelSheet.Content id="…" className="…look…">…</PanelSheet.Content>
//   </PanelSheet>
// The content is portalled out of the bar (no glass-effect containing block); its look (glass,
// borders) is the caller's.
export function PanelSheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return <Popover.Root open={open} onOpenChange={onOpenChange}>{children}</Popover.Root>;
}

function SheetAnchor({ children }: { children: ReactElement }) {
  return <Popover.Anchor asChild>{children}</Popover.Anchor>;
}

function SheetContent({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const focusSelf = useFocusSelfOnOpen();
  return (
    <Popover.Portal>
      <Popover.Content id={id} side="bottom" align="start" sideOffset={0} {...focusSelf} className={cn('w-popover-anchor outline-hidden', className)}>
        {children}
      </Popover.Content>
    </Popover.Portal>
  );
}

PanelSheet.Anchor = SheetAnchor;
PanelSheet.Trigger = DisclosureTrigger;
PanelSheet.Content = SheetContent;

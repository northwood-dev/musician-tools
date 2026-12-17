import { Fragment, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Card } from './Card';
import { cn } from '../utils/cn';
import { plural } from '../utils/plural';
import { useStickyBottom } from '../utils/stickyBottom';
import { fitActions } from '../utils/fitActions';
import { CloseButton } from './CloseButton';

// The shared bulk-action bar shown above a list once rows are selected (story 22.1).
// The Songlist bar is the visual reference (epic 22, decision D); the Catalog manage
// bar adopted it — its former grey bordered variant is gone.
//
// The component owns:
//   • the shell + the "N {noun} selected" label (the object name is a prop: the Songlist
//     says song/songs, the Catalog manage page entry/entries; its form comes from plural()),
//   • the `count === 0` guard — it returns null, so no page repeats `{n > 0 && ...}`,
//   • the `flex flex-wrap gap-between-sm` group the actions are dropped into.
// The actions themselves are 100% domain and stay in the pages, as `children`.
//
// DECISION (epic 22, C): there is NO generic <MultiSelectTable>. The columns
// legitimately differ per surface — the Songlist carries instrument/tuning/lastPlayed,
// the Catalog carries key/mode/timeSignature — so we share the BAR and the checkbox
// primitives (SelectionCheckbox.tsx), never the table. This closes the untracked
// descope of story 19.9: don't re-attempt that abstraction on the next surface.
// `relative z-30` is load-bearing, found in browser QA: the bar was a `.glass-effect`
// card, whose backdrop-filter creates a STACKING CONTEXT (not only the containing block
// the project already documents). A dropdown rendered `absolute z-20` inside a child of
// the bar is trapped in the bar's context, and the table that follows in the DOM paints
// straight over it — the menu shows the column headers through itself. Giving the bar
// its own z-index lifts the whole context above the table (and keeps doing so now that
// it is a plain <Card>). z-30 sits above the sticky `thead` (z-10) and below the app
// header (z-40) and modals (z-50).
const SHELL = 'relative z-30';
// #351: the bar stuck at the bottom of the list's column, a little off the edge. Placed after
// the list by the page, it rests under it once the list has scrolled by. Same z-30 as above.
const STUCK = 'sticky bottom-between-sm z-30';

// One action of the bar's Actions menu (#351): its name, what it does, and whether it is
// blocked (a request running).
export interface MenuAction {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}

// A secondary action (#362): shown as its button while it fits, else an item of the Actions
// menu. `render()` draws the button (and its panel); `render(anchor)` only its panel, opening
// at the Actions button. `label` names the menu item and is measured; `onSelect` is what the
// item does (open the panel).
export interface SecondaryAction extends MenuAction {
  key: string;
  render: (anchor?: RefObject<HTMLElement | null>) => ReactNode;
}

interface Common {
  count: number;
  // Object name for the label, singular; `nounPlural` when it isn't `noun` plus "s"
  // ("entry"/"entries"). The form for the count comes from plural() (#353).
  noun: string;
  nounPlural?: string;
  className?: string;
}

// The bar of #351: one line stuck at the bottom of the list. Actions by role:
//   primary      the one blue button (at most one; none when the page has no main action);
//                it always shows
//   secondary    quiet buttons, most important first, while they fit (#362: priority+); the
//                last one leaves for the Actions menu first
//   destructive  always in the Actions menu, red, after a separator
// plus the ✕ that clears the selection.
interface ByRole extends Common {
  primary?: ReactNode;
  secondary?: SecondaryAction[];
  destructive?: MenuAction;
  onClear: () => void;
  children?: undefined;
}

// The former bar (story 22.1): the actions as children, above the list. Kept until the
// Catalog's bars move to the roles (#363).
interface WithChildren extends Common {
  children: ReactNode;
  primary?: undefined;
  secondary?: undefined;
  destructive?: undefined;
  onClear?: undefined;
}

export type BulkActionBarProps = ByRole | WithChildren;

// The Actions menu's look: a panel's surface (Panel.tsx), its items pills like PANEL_ITEM.
const MENU = 'z-50 min-w-48 shadow-overlay rounded-lg border border-border bg-surface-overlay p-inside-xs outline-hidden';
const MENU_ITEM = 'block w-full text-left rounded-full px-inside-lg py-inside-sm text-sm outline-hidden cursor-pointer data-highlighted:bg-surface-hover data-disabled:opacity-50 data-disabled:cursor-not-allowed';
// The gap between the button and its menu, as the panels: between-sm (Radix takes pixels).
const BETWEEN_SM_PX = 8;
const ACTIONS_LABEL = 'Actions';
// The Actions button (#351): "Actions ⋯"; in a narrow bar (the card is a container, below 32rem:
// a phone, a column narrowed by the sidebar) only the ⋯, a round the height of its neighbours
// (its block padding on the sides too). Its name stays "Actions".
const ACTIONS_BUTTON = 'btn-secondary px-field-block @lg:px-inside-lg';

function ActionsFace() {
  return (
    <>
      <span className="hidden @lg:inline">{ACTIONS_LABEL}</span>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4">
        <circle cx="3" cy="8" r="1.5" />
        <circle cx="8" cy="8" r="1.5" />
        <circle cx="13" cy="8" r="1.5" />
      </svg>
    </>
  );
}

function ActionsMenu({ trigger, items, destructive }: {
  trigger: RefObject<HTMLButtonElement | null>;
  items: MenuAction[];
  destructive?: MenuAction;
}) {
  // An item opens something (a panel, a dialog) that takes the focus: the menu must not put it
  // back on Actions as it closes.
  const chosen = useRef(false);
  const choose = (action: MenuAction) => () => { chosen.current = true; action.onSelect(); };
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button ref={trigger} type="button" aria-label={ACTIONS_LABEL} className={ACTIONS_BUTTON}>
          <ActionsFace />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="end"
          sideOffset={BETWEEN_SM_PX}
          collisionPadding={BETWEEN_SM_PX}
          className={MENU}
          onCloseAutoFocus={event => { if (chosen.current) event.preventDefault(); chosen.current = false; }}
        >
          {items.map(item => (
            <DropdownMenu.Item key={item.label} className={cn(MENU_ITEM, 'text-text')} disabled={item.disabled} onSelect={choose(item)}>
              {item.label}
            </DropdownMenu.Item>
          ))}
          {destructive && items.length > 0 && <DropdownMenu.Separator className="my-between-xs border-t border-border" />}
          {destructive && (
            <DropdownMenu.Item className={cn(MENU_ITEM, 'text-danger')} disabled={destructive.disabled} onSelect={choose(destructive)}>
              {destructive.label}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// Priority+ (#362): what fits is measured in the page. The secondaries' and Actions' widths come
// from copies of their buttons (same classes, laid out but hidden, out of the flow); the primary's
// from itself; the room from the actions' area, which takes what the count and the ✕ leave.
// A narrow bar (#351, Q21): below the card's @lg (32rem), where the CSS switches to "Played on
// Guitar" and a bare ⋯, the count reads "2 selected" and the ✕ becomes the menu's first item.
// Nothing laid out (width 0: jsdom, a first render) is not narrow.
const NARROW_REM = 32;

function useFit(secondary: SecondaryAction[], destructive: boolean) {
  const row = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const primaryBox = useRef<HTMLSpanElement>(null);
  const copies = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(secondary.length);
  const [narrow, setNarrow] = useState(false);
  const labels = secondary.map(action => action.label).join('\n');

  useLayoutEffect(() => {
    const measure = () => {
      if (!row.current || !area.current || !copies.current) return;
      const width = (el: Element | null | undefined) => el?.getBoundingClientRect().width ?? 0;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const rowWidth = width(row.current);
      const isNarrow = rowWidth > 0 && rowWidth < NARROW_REM * rem;
      setNarrow(isNarrow);
      const buttons = [...copies.current.children];
      const gap = parseFloat(getComputedStyle(area.current).columnGap) || 0;
      setShown(fitActions({
        room: width(area.current),
        gap,
        primary: width(primaryBox.current),
        actions: width(buttons[buttons.length - 1]),
        secondaries: buttons.slice(0, -1).map(width),
        alwaysMenu: destructive || isNarrow,
      }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [row.current, area.current, primaryBox.current, copies.current]) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [labels, destructive]);

  return { row, area, primaryBox, copies, shown, narrow };
}

function StuckBar({ label, shortLabel, primary, secondary = [], destructive, onClear, className }: ByRole & { label: string; shortLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyBottom(ref);
  const actionsButton = useRef<HTMLButtonElement>(null);
  const { row, area, primaryBox, copies, shown, narrow } = useFit(secondary, !!destructive);
  const visible = secondary.slice(0, shown);
  const moved = secondary.slice(shown);
  const clear: MenuAction = { label: 'Clear selection', onSelect: onClear };
  const items = narrow ? [clear, ...moved] : moved;
  return (
    <div ref={ref} className={cn(STUCK, className)}>
      <Card padding="sm">
        <div ref={row} className="relative flex items-center gap-between-sm">
          <span className="shrink-0 text-sm font-semibold text-text whitespace-nowrap">{narrow ? shortLabel : label}</span>
          {!narrow && <CloseButton label="Clear selection" onClick={onClear} className="shrink-0" />}
          <div ref={area} className="flex min-w-0 flex-1 items-center justify-end gap-between-sm">
            {/* Least important on the left, so the most important sits by the main action. */}
            {[...visible].reverse().map(action => <Fragment key={action.key}>{action.render()}</Fragment>)}
            {primary && <span ref={primaryBox} className="inline-flex">{primary}</span>}
            {(destructive || items.length > 0) && (
              <ActionsMenu trigger={actionsButton} items={items} destructive={destructive} />
            )}
          </div>
          {/* A moved action keeps its panel, opening at the Actions button. */}
          {moved.map(action => <Fragment key={action.key}>{action.render(actionsButton)}</Fragment>)}
          {/* The copies measured for priority+: laid out, never seen nor reached. */}
          <div ref={copies} aria-hidden inert className="invisible absolute flex gap-between-sm">
            {secondary.map(action => <button key={action.key} type="button" tabIndex={-1} className="btn-secondary">{action.label}</button>)}
            <button type="button" tabIndex={-1} className={ACTIONS_BUTTON}><ActionsFace /></button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function BulkActionBar(props: BulkActionBarProps) {
  const { count, noun, nounPlural, className } = props;
  // Centralised guard: render NOTHING (not an empty node) so a `space-y-*` parent keeps
  // the exact spacing it had when each page guarded the bar itself.
  if (count === 0) return null;

  const label = `${count} ${plural(count, noun, nounPlural)} selected`;

  if (props.onClear) return <StuckBar {...props} label={label} shortLabel={`${count} selected`} />;

  return (
    <Card className={cn(SHELL, className)}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-between-md">
        <span className="text-sm font-semibold text-text">{label}</span>
        <div className="flex flex-wrap gap-between-sm">{props.children}</div>
      </div>
    </Card>
  );
}

export default BulkActionBar;

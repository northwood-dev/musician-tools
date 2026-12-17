import { useRef, type ReactNode } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Card } from './Card';
import { cn } from '../utils/cn';
import { plural } from '../utils/plural';
import { useStickyBottom } from '../utils/stickyBottom';
import { Chevron } from './Chevron';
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

interface Common {
  count: number;
  // Object name for the label, singular; `nounPlural` when it isn't `noun` plus "s"
  // ("entry"/"entries"). The form for the count comes from plural() (#353).
  noun: string;
  nounPlural?: string;
  className?: string;
}

// The bar of #351: one line stuck at the bottom of the list. Actions by role:
//   primary      the one blue button (at most one; none when the page has no main action)
//   secondary    quiet buttons, in their order of importance
//   destructive  always in the Actions menu, red (after a separator once other actions join it, #362)
// plus the ✕ that clears the selection.
interface ByRole extends Common {
  primary?: ReactNode;
  secondary?: ReactNode[];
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

function ActionsMenu({ destructive }: { destructive: MenuAction }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="btn-secondary inline-flex items-center gap-between-xs">
          Actions
          <Chevron direction="up" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="end" sideOffset={BETWEEN_SM_PX} collisionPadding={BETWEEN_SM_PX} className={MENU}>
          <DropdownMenu.Item
            className={cn(MENU_ITEM, 'text-danger')}
            disabled={destructive.disabled}
            onSelect={destructive.onSelect}
          >
            {destructive.label}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function StuckBar({ label, primary, secondary = [], destructive, onClear, className }: ByRole & { label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyBottom(ref);
  return (
    <div ref={ref} className={cn(STUCK, className)}>
      <Card>
        <div className="flex items-center gap-between-sm">
          <span className="text-sm font-semibold text-text whitespace-nowrap">{label}</span>
          <CloseButton label="Clear selection" onClick={onClear} />
          <div className="ml-auto flex flex-wrap items-center justify-end gap-between-sm">
            {secondary}
            {primary}
            {destructive && <ActionsMenu destructive={destructive} />}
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

  if (props.onClear) return <StuckBar {...props} label={label} />;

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

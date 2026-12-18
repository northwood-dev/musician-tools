import { Fragment, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Card } from './Card';
import { plural } from '../utils/plural';
import { useStickyBottom } from '../utils/stickyBottom';
import { fitActions } from '../utils/fitActions';
import { CloseButton } from './CloseButton';
import { Menu, type MenuItem } from './Menu';
import { ICON_BUTTON_RAISED_ROUND } from './iconButton';

// The selection bar (story 22.1, #351): the one bar of every list whose rows can be selected —
// the Songlist, the Catalog, a collection, the Catalog's manage and compose pages (#363).
//
// The component owns:
//   • the "N {noun} selected" label (the object name is a prop: song/songs, entry/entries; its
//     form comes from plural()) and the ✕ Clear selection,
//   • the `count === 0` guard — it returns null, so no page repeats `{n > 0 && ...}`,
//   • where the actions go: by role (below), what fits shown, the rest in the Actions menu.
// The actions themselves are domain and come from the pages, by role.
//
// DECISION (epic 22, C): there is NO generic <MultiSelectTable>. The columns
// legitimately differ per surface — the Songlist carries instrument/tuning/lastPlayed,
// the Catalog carries key/mode/timeSignature — so we share the BAR and the checkbox
// primitives (SelectionCheckbox.tsx), never the table. This closes the untracked
// descope of story 19.9: don't re-attempt that abstraction on the next surface.
//
// #351: stuck at the bottom of the list's column, a little off the edge. Placed after the list
// by the page, it rests under it once the list has scrolled by. z-30 is load-bearing (found in
// browser QA, story 22.1): it lifts the bar above the table's sticky `thead` (z-10) and keeps it
// below the app header (z-40) and modals (z-50).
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
// item does (open the panel); `open` says its panel is open: the bar then holds its layout, so
// the panel isn't rebuilt (losing what was chosen in it) by an action moving in or out.
export interface SecondaryAction extends MenuAction {
  key: string;
  open: boolean;
  render: (anchor?: RefObject<HTMLElement | null>) => ReactNode;
}

interface Common {
  count: number;
  // Object name for the label, singular; `nounPlural` when it isn't `noun` plus "s"
  // ("entry"/"entries"). The form for the count comes from plural() (#353).
  noun: string;
  nounPlural?: string;
}

// The bar of #351: one line stuck at the bottom of the list. Actions by role:
//   primary      the one blue button (at most one; none when the page has no main action);
//                it always shows
//   secondary    quiet buttons, most important first, while they fit (#362: priority+); the
//                last one leaves for the Actions menu first
//   destructive  always in the Actions menu, red, after a separator
// plus the ✕ that clears the selection (`busy`: a request runs, it can't).
// Narrow (below --container-bar-wide: a phone, a column narrowed by the sidebar): the count
// reads "2 selected", the ✕ becomes the menu's first item, Actions a bare ⋯ (a raised icon
// round). A page's own label follows with the @bar-wide: variant ("Played on Guitar").
export interface BulkActionBarProps extends Common {
  primary?: ReactNode;
  secondary?: SecondaryAction[];
  destructive?: MenuAction;
  onClear: () => void;
  busy?: boolean;
}

const ACTIONS_LABEL = 'Actions';

function Dots() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4">
      <circle cx="3" cy="8" r="1.5" />
      <circle cx="8" cy="8" r="1.5" />
      <circle cx="13" cy="8" r="1.5" />
    </svg>
  );
}

// The Actions button: "Actions ⋯", or in a narrow bar the bare ⋯ (an icon-only button is a
// raised icon round, iconButton.ts). Its name is "Actions" either way.
function actionsButton(narrow: boolean, props: { ref?: RefObject<HTMLButtonElement | null>; tabIndex?: number }) {
  return narrow
    ? <button type="button" aria-label={ACTIONS_LABEL} title={ACTIONS_LABEL} className={ICON_BUTTON_RAISED_ROUND} {...props}><Dots /></button>
    : <button type="button" className="btn-secondary" {...props}>{ACTIONS_LABEL}<Dots /></button>;
}

// The width from which the bar is wide, read from the tokens (--container-bar-wide, the same
// one the @bar-wide: variant uses). Not there (jsdom): never narrow.
function wideFrom(): number {
  const root = getComputedStyle(document.documentElement);
  const rem = parseFloat(root.fontSize) || 16;
  const value = root.getPropertyValue('--container-bar-wide').trim();
  return value.endsWith('rem') ? parseFloat(value) * rem : parseFloat(value) || 0;
}

// Priority+ (#362): what fits is measured in the page. The secondaries' and Actions' widths come
// from copies of their buttons (same classes, on one line, laid out but hidden, out of the flow);
// the primary's from itself; the room from the actions' area, which takes what the count and the
// ✕ leave. Narrow or not, from the card's content width (the row fills it), as the CSS does.
function useFit(secondary: SecondaryAction[], destructive: boolean, hasPrimary: boolean) {
  const row = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const primaryBox = useRef<HTMLSpanElement>(null);
  const copies = useRef<HTMLDivElement>(null);
  const [shownCount, setShownCount] = useState(secondary.length);
  const [narrow, setNarrow] = useState(false);
  const labels = secondary.map(action => action.label).join('\n');
  // A panel open holds the layout (see SecondaryAction.open).
  const held = secondary.some(action => action.open);

  useLayoutEffect(() => {
    if (held) return undefined;
    const measure = () => {
      if (!row.current || !area.current || !copies.current) return;
      const width = (el: Element | null | undefined) => el?.getBoundingClientRect().width ?? 0;
      const rowWidth = width(row.current);
      const wide = wideFrom();
      const isNarrow = rowWidth > 0 && wide > 0 && rowWidth < wide;
      setNarrow(isNarrow);
      const buttons = [...copies.current.children];
      const actions = buttons[isNarrow ? buttons.length - 1 : buttons.length - 2];
      setShownCount(fitActions({
        room: width(area.current),
        gap: parseFloat(getComputedStyle(area.current).columnGap) || 0,
        primary: width(primaryBox.current),
        actions: width(actions),
        secondaries: buttons.slice(0, -2).map(width),
        alwaysMenu: destructive || isNarrow,
      }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [row.current, area.current, primaryBox.current, copies.current]) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [labels, destructive, hasPrimary, held]);

  return { row, area, primaryBox, copies, shownCount, narrow };
}

function StuckBar({ label, shortLabel, primary, secondary = [], destructive, onClear, busy = false }: BulkActionBarProps & { label: string; shortLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyBottom(ref);
  const actionsRef = useRef<HTMLButtonElement>(null);
  const { row, area, primaryBox, copies, shownCount, narrow } = useFit(secondary, !!destructive, !!primary);
  const visible = secondary.slice(0, shownCount);
  const moved = secondary.slice(shownCount);
  const clear: MenuItem = { label: 'Clear selection', onSelect: onClear, disabled: busy };
  const groups: MenuItem[][] = [
    [...(narrow ? [clear] : []), ...moved],
    destructive ? [{ ...destructive, tone: 'danger' }] : [],
  ];
  return (
    <div ref={ref} className={STUCK}>
      <Card padding="sm">
        <div ref={row} className="relative flex items-center gap-between-sm">
          <span className="shrink-0 text-sm font-semibold text-text whitespace-nowrap">{narrow ? shortLabel : label}</span>
          {!narrow && <CloseButton label="Clear selection" onClick={onClear} disabled={busy} />}
          <div ref={area} className="flex min-w-0 flex-1 items-center justify-end gap-between-sm whitespace-nowrap">
            {/* Least important on the left, so the most important sits by the main action. */}
            {[...visible].reverse().map(action => <Fragment key={action.key}>{action.render()}</Fragment>)}
            {primary && <span ref={primaryBox} className="inline-flex">{primary}</span>}
            {groups.some(group => group.length > 0) && (
              <Menu side="top" trigger={actionsButton(narrow, { ref: actionsRef })} groups={groups} />
            )}
          </div>
          {/* A moved action keeps its panel, opening at the Actions button. */}
          {moved.map(action => <Fragment key={action.key}>{action.render(actionsRef)}</Fragment>)}
          {/* The copies measured for priority+: on one line whatever the room, never seen nor
              reached. The secondaries, then Actions wide, then Actions narrow. Inside a box that
              clips them (#380): on a phone their line is wider than the page and, invisible as
              it is, widened it (a sideways scroll). Clipped, their widths still read the same. */}
          <div aria-hidden inert className="invisible absolute inset-0 overflow-hidden">
            <div ref={copies} className="absolute flex w-max gap-between-sm whitespace-nowrap">
              {secondary.map(action => <button key={action.key} type="button" tabIndex={-1} className="btn-secondary">{action.label}</button>)}
              {actionsButton(false, { tabIndex: -1 })}
              {actionsButton(true, { tabIndex: -1 })}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function BulkActionBar(props: BulkActionBarProps) {
  const { count, noun, nounPlural } = props;
  // Centralised guard: render NOTHING (not an empty node), so no page guards the bar itself.
  if (count === 0) return null;
  const label = `${count} ${plural(count, noun, nounPlural)} selected`;
  return <StuckBar {...props} label={label} shortLabel={`${count} selected`} />;
}

export default BulkActionBar;

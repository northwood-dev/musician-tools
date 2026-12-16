import type { ReactNode } from 'react';
import { Card } from './Card';
import { cn } from '../utils/cn';
import { plural } from '../utils/plural';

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

export interface BulkActionBarProps {
  count: number;
  // Object name for the label, singular; `nounPlural` when it isn't `noun` plus "s"
  // ("entry"/"entries"). The form for the count comes from plural() (#353).
  noun: string;
  nounPlural?: string;
  children: ReactNode;
  className?: string;
}

export function BulkActionBar({ count, noun, nounPlural, children, className }: BulkActionBarProps) {
  // Centralised guard: render NOTHING (not an empty node) so a `space-y-*` parent keeps
  // the exact spacing it had when each page guarded the bar itself.
  if (count === 0) return null;

  const label = `${count} ${plural(count, noun, nounPlural)} selected`;

  return (
    <Card className={cn(SHELL, className)}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-between-md">
        <span className="text-sm font-semibold text-text">{label}</span>
        <div className="flex flex-wrap gap-between-sm">{children}</div>
      </div>
    </Card>
  );
}

export default BulkActionBar;

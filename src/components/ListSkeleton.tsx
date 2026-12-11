import { cn } from '../utils/cn';

// The two loading placeholders of the Catalog screens (story 22.5), previously copied
// row-for-row across five spots. Both are `aria-hidden` — they are visual filler, and
// the real "is it loading" signal belongs to the page (aria-busy / the fetched content).
//
// <ListSkeleton>       — a list/table placeholder: N grey bars.
// <DetailPageSkeleton> — a detail page placeholder: a title bar + a content block.
const BAR = 'rounded-sm bg-surface-muted motion-safe:animate-pulse';

// `rows` matches what the surface usually shows (a page of entries, a shorter list of
// collections); `className` lets a caller keep its own outer spacing.
// `label` (e.g. "Loading…") adds a named polite status for a page that has no other
// loading signal. Best effort: a live region mounted together with its text is not
// reliably announced (see Toast.tsx), but the label is always there to be read — before,
// the plain loading line had no role at all. Without `label`, the bars are visual
// filler only.
export function ListSkeleton({ rows = 6, className, label }: { rows?: number; className?: string; label?: string }) {
  const bars = (
    <div className={cn('space-y-between-sm', className)} aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`h-10 ${BAR}`} />
      ))}
    </div>
  );
  if (!label) return bars;
  return (
    <div role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      {bars}
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    // No frame of its own: the page wraps it in <Page>, so nothing jumps once loaded (#155).
    <div className="space-y-between-md" aria-hidden="true">
      <div className={`h-8 w-2/3 ${BAR}`} />
      <div className={`h-24 ${BAR}`} />
    </div>
  );
}

import type { ReactNode } from 'react';
import { cn } from '../utils/cn';

// The failed-load block of the design pass (#216): what a list says when it could not be
// loaded — a centred line saying WHAT didn't load ("Couldn't load the Catalog."), announced
// at once (alert), and a Retry under it. Laid out like <EmptyState>, which says a list is
// empty; this one says it never arrived, one shade darker because it is an error.
//
// ALWAYS MOUNTED: a live region that appears together with its message is not reliably
// announced (#153), so the page renders <LoadFailed failed={…}> from the start and only the
// content comes and goes. `label` names the region, since a page may hold another alert
// (an action's error). It replaced six hand-written "Something went wrong." + Retry copies.
export function LoadFailed({
  failed,
  children,
  onRetry,
  label = 'Loading error',
  className = '',
}: {
  failed: boolean;
  children: ReactNode;
  onRetry: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <div role="alert" aria-label={label}>
      {failed && (
        <div className={cn('px-inside-lg py-inside-xl text-center text-sm text-text-muted', className)}>
          <p>{children}</p>
          <button type="button" className="btn-secondary mt-between-md" onClick={onRetry}>Retry</button>
        </div>
      )}
    </div>
  );
}

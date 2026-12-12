import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogService, type CatalogSong } from '../services/catalogService';
import type { Song } from '../services/songService';
import { useAddAsInstrument } from '../hooks/useAddAsInstrument';
import AddAsInstrumentSelect from './AddAsInstrumentSelect';
import CatalogAddButton from './CatalogAddButton';
import { SectionTitle } from './Section';
import { SongName } from './SongName';
import { cn } from '../utils/cn';

// #184 / #191: when a Songlist search finds nothing, the Catalog is searched with the same
// text (never the Songlist's filters) and up to 5 entries can be added in place. The page
// puts an added song into its list, which then replaces this block (it matches the search).
export const SUGGESTION_LIMIT = 5;
const DEBOUNCE_MS = 300;

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'done'; items: CatalogSong[]; total: number };

export default function SonglistCatalogSuggestions({
  search,
  findExisting,
  onAdded,
  preferredInstrument,
}: {
  search: string;
  findExisting: (entry: { title: string; artist?: string | null }) => Song | null;
  onAdded: (song: Song) => void;
  preferredInstrument?: string;
}) {
  const headingId = useId();
  const addAs = useAddAsInstrument(preferredInstrument);
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    const timer = setTimeout(() => {
      catalogService.listCatalog({ search, limit: SUGGESTION_LIMIT }, controller.signal)
        .then(res => { if (!controller.signal.aborted) setState({ status: 'done', items: res.items, total: res.total }); })
        .catch(() => { if (!controller.signal.aborted) setState({ status: 'error' }); });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search]);

  return (
    <section aria-labelledby={headingId} className="mt-between-lg border-t border-border pt-inside-lg text-left">
      <SectionTitle id={headingId} size="sm" className="mb-between-md">From the Catalog</SectionTitle>
      {/* One live region, mounted with the block: only its text changes, so screen readers
          announce it reliably (the Toast's rule). The page's toast announces an add. */}
      <p aria-live="polite" className={cn('text-sm text-text-muted', state.status === 'done' && state.items.length > 0 && 'sr-only')}>
        {state.status === 'loading' && 'Searching the Catalog…'}
        {state.status === 'error' && "Couldn't search the Catalog right now."}
        {state.status === 'done' && (state.items.length === 0
          ? 'Nothing in the Catalog either.'
          : `${state.total} found in the Catalog.`)}
      </p>
      {state.status === 'done' && state.items.length > 0 && (
        <>
          <AddAsInstrumentSelect addAs={addAs} className="mb-between-md" />
          <ul className="divide-y divide-border-subtle">
            {state.items.map(entry => (
              <li key={entry.uid} className="flex flex-col sm:flex-row sm:items-center gap-between-sm py-inside-sm">
                <SongName song={entry} truncate className="flex-1" />
                <CatalogAddButton size="sm" entry={entry} existingSong={findExisting(entry)} addAs={addAs} onAdded={onAdded} />
              </li>
            ))}
          </ul>
          {state.total > state.items.length && (
            <Link to={`/catalog?search=${encodeURIComponent(search)}`} className="btn-link mt-between-sm inline-block">
              See all {state.total} in the Catalog
            </Link>
          )}
        </>
      )}
    </section>
  );
}

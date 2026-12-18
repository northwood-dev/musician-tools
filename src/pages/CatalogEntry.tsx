import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { catalogService, CatalogNotFoundError } from '../services/catalogService';
import type { CatalogSong } from '../services/catalogService';
import CatalogAddButton from '../components/CatalogAddButton';
import { DetailPageSkeleton } from '../components/ListSkeleton';
import { useSonglistMatcher } from '../hooks/useSonglistMatcher';
import { CATALOG_ENTRY_GONE_MESSAGE } from '../constants/catalogMessages';
import AddAsInstrumentSelect from '../components/AddAsInstrumentSelect';
import { useAddAsInstrument } from '../hooks/useAddAsInstrument';
import { Page, PageTitle } from '../components/Page';
import { Card } from '../components/Card';
import { LoadFailed } from '../components/LoadFailed';

// Read-only detail of a Catalog entry (story 19.3). Intrinsic fields only (DL-17) +
// clickable streaming links. A deep-link to a removed/unknown entry shows a calm
// not-found. The "Add to my songlist" button is story 19.4 (no Add here).

const asList = (value: string[] | string | null | undefined): string =>
  Array.isArray(value) ? value.join(', ') : (value ?? '');

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-text-subtle">{label}</div>
      <div className="text-text">{value}</div>
    </div>
  );
}

export default function CatalogEntry() {
  const { uid } = useParams();
  const { findExisting, addToCache } = useSonglistMatcher(); // "already in songlist" flag (19.4)
  const addAs = useAddAsInstrument();
  const [entry, setEntry] = useState<CatalogSong | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0); // Retry after a failed load (#385)

  useEffect(() => {
    if (!uid) return;
    const ctrl = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError(false);
    catalogService.getCatalogEntry(uid, ctrl.signal)
      .then(e => { setEntry(e); setLoading(false); })
      .catch(err => {
        if (err?.name === 'AbortError') return;
        if (err instanceof CatalogNotFoundError) setNotFound(true);
        else setError(true);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [uid, reloadToken]);

  // Loading, or a failed load (#385): one page, so the failed-load region stays mounted from the
  // first render through Retry (LoadFailed's rule: a live region appearing with its message is
  // not reliably announced). It keeps its one h1; the skeleton stands in while loading.
  if (loading || (error && !notFound)) {
    return (
      <Page width="content" back={{ label: 'Catalog', to: '/catalog' }}>
        <PageTitle className="sr-only">Catalog entry</PageTitle>
        <LoadFailed failed={!loading && error} onRetry={() => setReloadToken(t => t + 1)}>Couldn't load the catalog entry.</LoadFailed>
        {loading && <DetailPageSkeleton />}
      </Page>
    );
  }

  if (notFound || !entry) {
    return (
      <Page width="content" title="Catalog entry not found">
        <p className="text-text-muted">{CATALOG_ENTRY_GONE_MESSAGE}</p>
        <Link to="/catalog" className="btn-secondary mt-between-lg">Browse the Catalog</Link>
      </Page>
    );
  }

  const links = entry.streamingLinks || [];

  return (
    <Page width="content" back={{ label: 'Catalog', to: '/catalog' }}>
      {/* Artist-led header (DL-18). */}
      <p className="text-sm text-text-subtle">{entry.artist || '—'}</p>
      <PageTitle className="mb-between-lg">{entry.title}</PageTitle>

      <AddAsInstrumentSelect
        addAs={addAs}
        className="mb-between-xl"
        action={<CatalogAddButton entry={entry} existingSong={findExisting(entry)} addAs={addAs} onAdded={addToCache} />}
      />

      <Card className="sm:p-inside-xl grid grid-cols-2 sm:grid-cols-3 gap-between-lg">
        <Field label="Key" value={entry.key} />
        <Field label="BPM" value={entry.bpm ?? undefined} />
        <Field label="Mode" value={entry.mode} />
        <Field label="Time signature" value={entry.timeSignature} />
        <Field label="Duration (s)" value={entry.durationSeconds ?? undefined} />
        <Field label="Genre" value={asList(entry.genre)} />
        <Field label="Language" value={asList(entry.language)} />
        <Field label="Album" value={entry.album} />
        <Field label="Pitch standard" value={entry.pitchStandard ?? undefined} />
      </Card>

      {links.length > 0 && (
        <div className="mt-between-xl">
          <div className="text-xs uppercase tracking-wide text-text-subtle mb-between-sm">Listen</div>
          <div className="flex flex-wrap gap-between-sm">
            {links.map(link => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary btn-sm"
              >
                {link.label}
              </a>
            ))}
          </div>
        </div>
      )}
    </Page>
  );
}

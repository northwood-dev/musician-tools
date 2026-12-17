import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { catalogService, CollectionNotFoundError } from '../services/catalogService';
import type { CatalogCollectionDetail } from '../services/catalogService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DetailPageSkeleton } from '../components/ListSkeleton';
import { AddSelectedButton } from '../components/AddSelectedButton';
import { BulkActionBar } from '../components/BulkActionBar';
import { RowSelectionCheckbox, SelectAllCheckbox } from '../components/SelectionCheckbox';
import { selectionCell } from '../utils/selectionCell';
import { useRowSelection } from '../hooks/useRowSelection';
import { useBulkAddToSonglist, describeAddRecap, isAddRecapNegative } from '../hooks/useBulkAddToSonglist';
import { BulkRecap } from '../components/BulkRecap';
import { CATALOG_ENTRY_GONE_MESSAGE } from '../constants/catalogMessages';
import AddAsInstrumentSelect from '../components/AddAsInstrumentSelect';
import { useAddAsInstrument, describeAddAsChoice } from '../hooks/useAddAsInstrument';
import { Notice } from '../components/Notice';
import { Page, PageTitle } from '../components/Page';
import { EmptyState } from '../components/EmptyState';
import { songLabel } from '../utils/songLabel';
import { cn } from '../utils/cn';
import { Card } from '../components/Card';
import { plural } from '../utils/plural';

// Story 20.4: user-facing detail of a curated Collection. Shows its members and lets
// the user import the WHOLE collection into their Songlist in one action (a mirror
// Playlist is created/reused server-side, story 20.3). Non-curators see published
// members only (backend draft-safety, 20.1). A deep-link to a removed collection shows
// a calm not-found. Mirrors CatalogEntry's shape.

export default function CatalogCollection() {
  const { uid } = useParams();
  const [collection, setCollection] = useState<CatalogCollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(false);

  const addAs = useAddAsInstrument();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  // Persistent inline result banner (not a transient toast — the import recap must stay
  // visible until the user acts/navigates).
  const [result, setResult] = useState<{ message: string; isError: boolean } | null>(null);

  // Story 22.4: pick a subset instead of taking the whole collection. Not paginated →
  // select-all REPLACES. No duplicate-flag matcher on this page (epic 22, decision B):
  // the 409 stays the server's answer, and this view has no per-row Add to reflect it.
  const selection = useRowSelection();
  const bulkAdd = useBulkAddToSonglist();
  const [confirmAddOpen, setConfirmAddOpen] = useState(false);
  // Entries found to be gone by a bulk add (#32). Transient: this page has no reload of its
  // own, so they last as long as it does, and opening it again asks the server.
  const [goneUids, setGoneUids] = useState<Set<string>>(new Set());
  const selectableUids = (collection?.songs ?? []).map(s => s.uid).filter(u => !goneUids.has(u));

  // Only one feedback banner at a time: the whole-collection recap and the subset recap
  // describe different actions and must not stack (three live regions already compete
  // on these pages).
  const userToggle = (u: string) => { bulkAdd.setRecap(null); selection.toggle(u); };
  const userSelectAll = (uids: string[]) => {
    bulkAdd.setRecap(null);
    if (selection.anyDisplayedSelected(uids)) selection.clear();
    else selection.selectOnly(uids);
  };

  const handleAddSelected = async () => {
    // `importing` too: the mutual exclusion must hold in BOTH handlers, not only in the
    // buttons — a dialog opened before the other action started stays live (lesson 22.3).
    if (importing) return;
    const chosen = addAs.requireChoice();
    if (!chosen) return;
    setResult(null); // the whole-collection banner is about another action
    const res = await bulkAdd.run(Array.from(selection.selected), chosen.instrument);
    if (!res) return;
    selection.removeMany(res.settledUids);
    setGoneUids(prev => new Set([...prev, ...res.goneUids]));
    setConfirmAddOpen(false);
  };

  useEffect(() => {
    if (!uid) return;
    const ctrl = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError(false);
    catalogService.getCollection(uid, ctrl.signal)
      .then(c => { setCollection(c); setLoading(false); })
      .catch(err => {
        if (err?.name === 'AbortError') return;
        if (err instanceof CollectionNotFoundError) setNotFound(true);
        else setError(true);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [uid]);

  const handleImport = async () => {
    if (!collection || importing || bulkAdd.running) return;
    const chosen = addAs.requireChoice();
    if (!chosen) return;
    bulkAdd.setRecap(null); // this banner replaces the subset recap
    setImporting(true);
    try {
      const recap = await catalogService.importCollection(collection.uid, chosen.instrument);
      // Build the recap from segments so an all-skipped re-import reads clearly
      // ("3 already in your songlist") instead of a confusing "Added 0 · …".
      const parts: string[] = [];
      if (recap.added) parts.push(`Added ${recap.added} ${plural(recap.added, 'song')}`);
      if (recap.skipped) parts.push(`${recap.skipped} already in your songlist`);
      if (recap.failed) parts.push(`${recap.failed} failed`);
      setResult({ message: parts.length ? parts.join(' · ') : 'Nothing to import.', isError: false });
      setConfirmOpen(false);
    } catch (err) {
      setResult({
        message: err instanceof CollectionNotFoundError
          ? 'This collection no longer exists.'
          : 'Could not import the collection.',
        isError: true,
      });
      setConfirmOpen(false);
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    // The page keeps its one h1 while loading; the skeleton stands in for what we see.
    return (
      <Page width="wide">
        <PageTitle className="sr-only">Collection</PageTitle>
        <DetailPageSkeleton />
      </Page>
    );
  }

  if (notFound || error || !collection) {
    return (
      <Page width="content" title={notFound ? 'Collection not found' : 'Something went wrong'}>
        <p className="text-text-muted">
          {notFound ? 'This collection no longer exists.' : 'The collection could not be loaded. Please try again in a moment.'}
        </p>
        <Link to="/catalog" className="btn-secondary mt-between-lg">Browse the Catalog</Link>
      </Page>
    );
  }

  const count = collection.songs.length;

  return (
    // The wide page, like the other list screens: a song table squeezed into a reading
    // column does not read as "the Songlist display" (epic 22, #155).
    <Page
      width="wide"
      back={{ label: 'Catalog', to: '/catalog' }}
      title={collection.name}
      description={(
        <>
          {collection.description && <span className="block">{collection.description}</span>}
          <span className="block">{count} {plural(count, 'song')}</span>
        </>
      )}
    >
      {/* #367: "Add as" and the button it sets, on one line (the button below on a narrow
          screen), each at its own width: a column flex stretched the button across the page.
          Aligned on their bottom: on a phone "Add as" goes above its field, and the button
          then sits beside the field, not beside the label. */}
      <div className="mb-between-md flex flex-wrap items-end gap-between-md">
        <AddAsInstrumentSelect addAs={addAs} disabled={bulkAdd.running || importing} />
        <button
          type="button"
          className="btn-primary"
          onClick={() => { if (addAs.requireChoice()) setConfirmOpen(true); }}
          disabled={importing || count === 0 || bulkAdd.running || confirmAddOpen}
        >
          {importing ? 'Adding…' : 'Add collection to my songlist'}
        </button>
      </div>

      {/* Persistent inline result — stays visible after the import (not a fleeting toast). */}
      {result && (
        <Notice key={result.isError ? 'error' : 'success'} tone={result.isError ? 'error' : 'success'} className="mb-between-xl">
          {!result.isError && <span aria-hidden="true">✓ </span>}
          {result.message}
        </Notice>
      )}

      {/* Never inside the bar: a settled batch empties the selection and would take a recap
          living inside it down too. */}
      {bulkAdd.recap && (
        <BulkRecap
          key={isAddRecapNegative(bulkAdd.recap) ? 'recap-alert' : 'recap-status'}
          message={describeAddRecap(bulkAdd.recap)}
          negative={isAddRecapNegative(bulkAdd.recap)}
          onDismiss={() => bulkAdd.setRecap(null)}
          className="mb-between-lg"
        />
      )}

      {count === 0 ? (
        <EmptyState>This collection is empty.</EmptyState>
      ) : (
        <Card padding="none" className="overflow-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-surface-muted">
              <tr className="text-left text-text-subtle">
                <th scope="col" className={selectionCell('px-inside-md py-inside-sm w-12 text-center')}>
                  <SelectAllCheckbox
                    allSelected={selection.allDisplayedSelected(selectableUids)}
                    someSelected={selection.someDisplayedSelected(selectableUids)}
                    onToggle={() => userSelectAll(selectableUids)}
                    disabled={bulkAdd.running}
                  />
                </th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Artist</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Title</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Key</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium text-right">BPM</th>
              </tr>
            </thead>
            <tbody>
              {collection.songs.map(entry => (
                // No row click: this view has no per-song destination.
                <tr
                  key={entry.uid}
                  className={cn('border-t border-border-subtle', selection.isSelected(entry.uid) && 'bg-selected')}
                >
                  <td className={selectionCell('px-inside-md py-inside-sm w-12 text-center')}>
                    <RowSelectionCheckbox
                      checked={selection.isSelected(entry.uid)}
                      onChange={() => userToggle(entry.uid)}
                      label={songLabel(entry)}
                      disabled={bulkAdd.running || goneUids.has(entry.uid)}
                    />
                  </td>
                  <td className="px-inside-md py-inside-sm text-text whitespace-nowrap">{entry.artist || '—'}</td>
                  <td className="px-inside-md py-inside-sm font-medium text-text">
                    {entry.title}
                    {goneUids.has(entry.uid) && (
                      <span role="status" className="block text-xs font-normal text-text-subtle">{CATALOG_ENTRY_GONE_MESSAGE}</span>
                    )}
                  </td>
                  <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap">{entry.key || '—'}</td>
                  <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap text-right">{entry.bpm ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* #363: the selection bar (#351), stuck at the bottom of the list, after it. */}
      <BulkActionBar
        count={selection.size}
        noun="song"
        onClear={() => { bulkAdd.setRecap(null); selection.clear(); }}
        busy={bulkAdd.running}
        primary={
          <AddSelectedButton onClick={() => { if (addAs.requireChoice()) setConfirmAddOpen(true); }} disabled={bulkAdd.running || importing} />
        }
      />

      <ConfirmDialog
        isOpen={confirmAddOpen}
        title={`Add ${selection.size} ${plural(selection.size, 'song')} to my songlist`}
        // Said out loud: the button right above DOES create a mirror playlist. A subset
        // does not (epic 22, decision B) — the two must not look interchangeable.
        message={`Add ${selection.size} selected ${plural(selection.size, 'song')} to your Songlist? No playlist is created — only "Add collection to my songlist" does that. ${describeAddAsChoice(addAs.choice)}`}
        confirmText={bulkAdd.running ? 'Adding…' : 'Add to my songlist'}
        cancelText="Cancel"
        onConfirm={handleAddSelected}
        onCancel={() => { if (!bulkAdd.running) setConfirmAddOpen(false); }}
      />

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Add collection to my songlist"
        message={`Add ${count} ${plural(count, 'song')} to your Songlist? A "${collection.name}" playlist will be created or reused. ${describeAddAsChoice(addAs.choice)}`}
        confirmText={importing ? 'Adding…' : 'Add to my songlist'}
        cancelText="Cancel"
        onConfirm={handleImport}
        onCancel={() => { if (!importing) setConfirmOpen(false); }}
      />

    </Page>
  );
}

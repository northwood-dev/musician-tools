import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { catalogService, CollectionNotFoundError } from '../services/catalogService';
import type { CatalogCollectionDetail, CatalogSong } from '../services/catalogService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ListSkeleton } from '../components/ListSkeleton';
import { LoadFailed } from '../components/LoadFailed';
import { Toast } from '../components/Toast';
import { BulkActionBar } from '../components/BulkActionBar';
import { RowSelectionCheckbox, SelectAllCheckbox } from '../components/SelectionCheckbox';
import { selectionCell } from '../utils/selectionCell';
import { cn } from '../utils/cn';
import { Field } from '../components/Field';
import { SectionTitle } from '../components/Section';
import { useRowSelection } from '../hooks/useRowSelection';
import { runBounded, BatchSkippedError } from '../utils/runBounded';
import { useGlobalToast } from '../contexts/GlobalToastContext';
import { describeAbandonedWork, worthReporting } from '../hooks/useBulkAddToSonglist';
import {
  comboboxInputAria,
  comboboxOptionAria,
  handleComboKeyDown,
  useScrollHighlightIntoView,
} from '../utils/comboboxKeyboard';
import { BulkRecap } from '../components/BulkRecap';
import { Page, PageTitle } from '../components/Page';
import { EmptyState } from '../components/EmptyState';
import { Tag } from '../components/Chip';
import { songLabel } from '../utils/songLabel';
import { Card } from '../components/Card';

// Curator Collection composer (story 20.2). Lives at /catalog/manage/collections/:uid:
// rename / delete the Collection, see its member entries (Remove each), and Add entries
// via a keyboard-accessible search typeahead (no drag, DL-14). Curator-only; reuses the
// backend Collections API (20.1). The typeahead reuses the shared comboboxKeyboard utils
// (NOT AutocompleteInput, which is a string picker).

const DEBOUNCE_MS = 280;
const SEARCH_LIMIT = 10;
// Same pool as the other bulk actions (22.2). Members are not paginated, so a batch is
// bounded by the size of the collection.
const REMOVE_CONCURRENCY = 4;

// Outcome of a bulk removal, kept OUTSIDE <BulkActionBar> (it unmounts itself at zero
// selection, and a fully successful removal empties the selection — the recap would
// vanish as it is written). Two segments only: the endpoint is unconditionally
// idempotent (destroy + 200 even for an absent link), so "already removed" is not a
// state the backend can report and a rejection is always a real error.
interface RemoveRecap {
  removed: number;
  failed: number;
}

function DraftBadge() {
  return (
    <span className="ml-between-sm"><Tag>Draft</Tag></span>
  );
}

export default function CatalogCollectionCompose() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { uid = '' } = useParams();

  const [collection, setCollection] = useState<CatalogCollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [refetchToken, setRefetchToken] = useState(0);

  // Rename
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const savingNameRef = useRef(false); // in-flight guard (Enter can fire before re-render)

  // Delete
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Add-by-search typeahead
  const [searchInput, setSearchInput] = useState('');
  const [results, setResults] = useState<CatalogSong[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Story 22.3: members are a selectable table. Ephemeral selection (no persistKey) and
  // NOT paginated, so select-all REPLACES the selection instead of unioning a page in.
  const selection = useRowSelection();
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removingRef = useRef(false); // in-flight guard: the render-time flag lags a click
  const [removeRecap, setRemoveRecap] = useState<RemoveRecap | null>(null);
  const mountedRef = useRef(true);
  const batchAbortRef = useRef<AbortController | null>(null);
  const { showGlobalToast } = useGlobalToast();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Story 24.2 — drain the queue: what has not started writes nothing.
      batchAbortRef.current?.abort();
    };
  }, []);

  // The recap closes at the user's next selection gesture. Driven by the HANDLERS, not
  // by comparing selection snapshots: a fingerprint also fires on the batch's own
  // removeMany, and on any tick that slips through the render lag before the boxes are
  // disabled — killing the recap on the very frame it appears.
  const userToggle = (uid: string) => { setRemoveRecap(null); selection.toggle(uid); };
  const userSelectAll = (uids: string[]) => {
    setRemoveRecap(null);
    if (selection.anyDisplayedSelected(uids)) selection.clear();
    else selection.selectOnly(uids); // not paginated: select-all REPLACES
  };

  // A different collection means a different set of members: an inherited selection
  // would fire DELETEs at uids that are not its members (the endpoint is idempotent, so
  // they would all "succeed" and the recap would claim removals that never happened),
  // and an empty collection renders no checkbox to untick it with.
  useEffect(() => { selection.clear(); setRemoveRecap(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // Fetch the collection + its members (StrictMode-safe: abort on unmount/supersede).
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(false);
    setNotFound(false);
    catalogService.getCollection(uid, ctrl.signal)
      .then(res => { setCollection(res); setLoading(false); })
      .catch(err => {
        if (err?.name === 'AbortError') return;
        if (err instanceof CollectionNotFoundError) setNotFound(true);
        else setError(true);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [uid, refetchToken]);

  const memberIds = new Set((collection?.songs ?? []).map(s => s.uid));
  // Exclude current members at RENDER (not inside the search effect), so adding/removing
  // a member never refetches or reopens the dropdown, and a stale in-flight result can't
  // re-surface a just-added entry.
  const visibleResults = results.filter(r => !memberIds.has(r.uid));

  // Debounced search → catalog entries (curator sees drafts). The in-flight request is
  // aborted on cleanup (unmount / next keystroke), so it never paints after unmount.
  useEffect(() => {
    const q = searchInput.trim();
    if (!q) { setResults([]); setOpen(false); setActiveIndex(-1); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchAbortRef.current = ctrl;
      catalogService.listCatalog({ search: q, includeDrafts: true, sort: 'artist', limit: SEARCH_LIMIT }, ctrl.signal)
        .then(res => { setResults(res.items); setOpen(res.items.length > 0); setActiveIndex(-1); })
        .catch(err => { if (err?.name !== 'AbortError') { setResults([]); setOpen(false); } });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [searchInput]);

  useScrollHighlightIntoView(listRef, activeIndex, open);

  // Role gate AFTER hooks (stable hook order). Not a 404 oracle.
  if (!user?.isCurator) {
    return <Navigate to="/" replace />;
  }

  const addEntry = async (entry: CatalogSong) => {
    if (!collection || memberIds.has(entry.uid)) return;
    setOpen(false);
    setActiveIndex(-1);
    // optimistic append; dedupe in the updater so a fast double-add can't duplicate a
    // member (render-time visibleResults then drops it from the dropdown).
    setCollection(prev => (prev && !prev.songs.some(s => s.uid === entry.uid)) ? { ...prev, songs: [...prev.songs, entry] } : prev);
    try {
      await catalogService.addSongToCollection(collection.uid, entry.uid);
      showToast(`Added "${songLabel(entry)}"`);
    } catch {
      // revert on failure
      setCollection(prev => prev ? { ...prev, songs: prev.songs.filter(s => s.uid !== entry.uid) } : prev);
      showToast('Could not add that entry.');
    }
  };

  // Bulk removal (22.3) — replaces the per-row Remove: one removal path only.
  // Best-effort like every batch in this epic: a failing entry stays in the table AND
  // stays ticked, so the batch is replayable as-is.
  const handleRemoveSelected = async () => {
    // Guards close the dialog instead of returning silently: the selection can be
    // emptied while the dialog is open (the boxes are only frozen once the batch
    // starts), and a mute "Remove 0 entries" dialog that ignores its own button is a
    // dead end.
    if (!collection || selection.size === 0) { setConfirmRemoveOpen(false); return; }
    if (removingRef.current || deleting) return;
    removingRef.current = true;
    setRemoving(true);
    setRemoveRecap(null); // the previous batch's numbers must not hang over this one
    const uids = Array.from(selection.selected);

    const controller = new AbortController();
    batchAbortRef.current = controller;

    try {
      // The signal drives the QUEUE, not the requests: an in-flight removal is allowed to
      // finish so the recap can state it truthfully (story 24.2, decision A).
      const results = await runBounded(uids, REMOVE_CONCURRENCY, u =>
        catalogService.removeSongFromCollection(collection.uid, u), controller.signal);

      const removed = uids.filter((_, i) => results[i].status === 'fulfilled');
      // Never-started items are NOT failures — they touched nothing.
      const skipped = results.filter(r => r.status === 'rejected' && r.reason instanceof BatchSkippedError).length;

      if (!mountedRef.current) {
        const failed = uids.length - removed.length - skipped;
        // Speaks on failures too: a failed removal may have reached the server.
        if (worthReporting(removed.length, failed)) {
          showGlobalToast(describeAbandonedWork({
            what: 'songs were being removed from the collection',
            landed: removed.length, skipped, failed,
          }));
        }
        return;
      }

      const removedSet = new Set(removed);
      // Only what actually left the collection leaves the table.
      setCollection(prev => prev ? { ...prev, songs: prev.songs.filter(s => !removedSet.has(s.uid)) } : prev);
      setRemoveRecap({ removed: removed.length, failed: uids.length - removed.length - skipped });
      selection.removeMany(removed);
      setConfirmRemoveOpen(false);
    } finally {
      // `runBounded` never rejects, but an unexpected throw must not strand the page:
      // every control on it is gated on `removing`, including the dialog's own Cancel.
      removingRef.current = false;
      if (mountedRef.current) setRemoving(false);
    }
  };

  const startRename = () => { if (collection) { setNameDraft(collection.name); setRenaming(true); } };
  const saveRename = async () => {
    if (!collection || savingNameRef.current) return;
    const name = nameDraft.trim();
    if (!name || name === collection.name) { setRenaming(false); return; }
    savingNameRef.current = true;
    setSavingName(true);
    try {
      const updated = await catalogService.updateCollection(collection.uid, { name });
      setCollection(prev => prev ? { ...prev, name: updated.name } : prev);
      setRenaming(false);
      showToast('Collection renamed');
    } catch {
      showToast('Could not rename the collection.');
    } finally {
      setSavingName(false);
      savingNameRef.current = false;
    }
  };

  const handleDelete = async () => {
    // `removing` too: confirming a delete while a removal batch is in flight would
    // navigate away mid-batch. Freezing the header button is not enough — a dialog
    // opened BEFORE the batch started stays live.
    if (!collection || deleting || removing) return;
    setDeleting(true);
    try {
      await catalogService.deleteCollection(collection.uid);
      navigate('/catalog/manage?tab=collections');
    } catch {
      showToast('Could not delete the collection.');
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  const memberUids = collection?.songs.map(s => s.uid) ?? [];

  return (
    <Page width="content">
      <Link to="/catalog/manage?tab=collections" className="text-sm text-accent-text hover:underline">
        ← Back to collections
      </Link>

      {/* The page keeps its one h1 before the collection is known (loading, gone, error). */}
      {!collection && <PageTitle className="sr-only">Collection</PageTitle>}

      {loading && !collection && !notFound && (
        <ListSkeleton rows={5} className="mt-between-lg" />
      )}

      {notFound && (
        <div className="mt-section text-center">
          <p className="text-text-muted">This collection no longer exists.</p>
          <Link to="/catalog/manage?tab=collections" className="btn-secondary mt-between-md inline-block">Back to collections</Link>
        </div>
      )}

      <LoadFailed failed={error} onRetry={() => setRefetchToken(t => t + 1)}>Couldn't load the collection.</LoadFailed>

      {collection && (
        <>
          {/* Header: name + rename + delete */}
          <div className="mt-between-lg flex flex-wrap items-center justify-between gap-between-md">
            {renaming ? (
              <div className="flex items-center gap-between-sm">
                <PageTitle className="sr-only">{collection.name}</PageTitle>
                <input
                  className="input-base"
                  aria-label="Collection name"
                  value={nameDraft}
                  onChange={e => setNameDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setRenaming(false); }}
                  autoFocus
                />
                <button type="button" className="btn-primary btn-sm" onClick={saveRename} disabled={savingName}>
                  {savingName ? 'Saving…' : 'Save'}
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setRenaming(false)} disabled={savingName}>Cancel</button>
              </div>
            ) : (
              // The Rename button sits next to the title, not inside it: a heading's name
              // is the collection's name only.
              <div className="flex items-baseline gap-between-md">
                <PageTitle>{collection.name}</PageTitle>
                <span className="text-sm">
                  <button type="button" className="btn-link" onClick={startRename}>
                    Rename
                  </button>
                </span>
              </div>
            )}
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => setConfirmOpen(true)}
              // Frozen during a batch AND while the removal dialog is open: the two
              // destructive paths must not interleave, and two stacked modals would give
              // the page two "Cancel" buttons with no focus trap to tell them apart.
              disabled={removing || confirmRemoveOpen}
            >
              Delete collection
            </button>
          </div>

          {/* Add-by-search typeahead */}
          <Field label="Add an entry" className="relative mt-between-xl">
            {control => <>
              <input
                {...control}
                type="text"
                className="input-base"
                placeholder="Search by artist or title…"
                value={searchInput}
                disabled={removing}
                onChange={e => setSearchInput(e.target.value)}
                onKeyDown={e => handleComboKeyDown(e, visibleResults, activeIndex, setActiveIndex, setOpen, addEntry)}
                onFocus={() => { if (visibleResults.length > 0) setOpen(true); }}
                onBlur={() => setTimeout(() => setOpen(false), 200)}
                {...comboboxInputAria('collection-search-list', open, activeIndex)}
              />
              {open && visibleResults.length > 0 && (
                <div
                  ref={listRef}
                  id="collection-search-list"
                  role="listbox"
                  className="absolute top-full left-0 right-0 mt-between-xs bg-surface-field border border-border-strong rounded-md shadow-overlay z-50 max-h-64 overflow-y-auto"
                >
                  {visibleResults.map((entry, index) => (
                    <button
                      key={entry.uid}
                      type="button"
                      {...comboboxOptionAria('collection-search-list', index, activeIndex)}
                      className={cn('w-full text-left px-inside-md py-inside-sm text-sm text-text border-b border-border last:border-b-0 min-h-tap-target', index === activeIndex && 'bg-accent-soft')}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={e => e.preventDefault() /* keep input focus so blur-close doesn't cancel the click */}
                      onClick={() => addEntry(entry)}
                    >
                      {songLabel(entry)}
                      {entry.publishedAt == null && <DraftBadge />}
                    </button>
                  ))}
                </div>
              )}
            </>}
          </Field>

          {/* Members */}
          <SectionTitle className="mt-section mb-between-sm" aria-live="polite">
            Entries ({collection.songs.length})
          </SectionTitle>
          {/* Bulk bar: hides itself at zero selection (22.1). */}
          <BulkActionBar count={selection.size} noun="entry" nounPlural="entries">
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => setConfirmRemoveOpen(true)}
              disabled={removing || deleting || confirmOpen}
            >
              Remove selected
            </button>
          </BulkActionBar>

          {/* Recap: a SIBLING of the bar, never a child — a fully successful removal
              empties the selection and would take the recap down with the bar. */}
          {removeRecap && (
            <BulkRecap
              // Keyed on severity: a live region whose role mutates in place is not
              // reliably re-announced — remounting it is.
              key={removeRecap.failed > 0 ? 'recap-alert' : 'recap-status'}
              negative={removeRecap.failed > 0}
              onDismiss={() => setRemoveRecap(null)}
              className="mt-between-lg"
              message={<>
                {[
                  `${removeRecap.removed} removed`,
                  removeRecap.failed > 0 ? `${removeRecap.failed} failed` : null,
                ].filter(Boolean).join(' · ')}.
                {removeRecap.failed > 0 && ' The failed entries are still selected, so you can retry.'}
              </>}
            />
          )}

          {collection.songs.length === 0 ? (
            <EmptyState>No entries yet — search above to add some.</EmptyState>
          ) : (
            <Card padding="none" className="mt-between-sm overflow-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-surface-muted">
                  <tr className="text-left text-text-subtle">
                    <th className={selectionCell('px-inside-md py-inside-sm w-12 text-center')}>
                      <SelectAllCheckbox
                        allSelected={selection.allDisplayedSelected(memberUids)}
                        someSelected={selection.someDisplayedSelected(memberUids)}
                        onToggle={() => userSelectAll(memberUids)}
                        disabled={removing}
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
                    // No row click: unlike the other tables, this screen has no
                    // destination to open — composing is what happens here.
                    <tr
                      key={entry.uid}
                      className={cn('border-t border-border-subtle', selection.isSelected(entry.uid) && 'bg-selected')}
                    >
                      <td className={selectionCell('px-inside-md py-inside-sm w-12 text-center')}>
                        <RowSelectionCheckbox
                          checked={selection.isSelected(entry.uid)}
                          onChange={() => userToggle(entry.uid)}
                          label={songLabel(entry)}
                          disabled={removing}
                        />
                      </td>
                      <td className="px-inside-md py-inside-sm text-text whitespace-nowrap">{entry.artist || '—'}</td>
                      <td className="px-inside-md py-inside-sm font-medium text-text">
                        {entry.title}
                        {entry.publishedAt == null && <DraftBadge />}
                      </td>
                      <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap">{entry.key || '—'}</td>
                      <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap text-right">{entry.bpm ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={confirmRemoveOpen}
        title={`Remove ${selection.size} ${selection.size === 1 ? 'entry' : 'entries'}`}
        message={collection
          ? `Remove ${selection.size} selected ${selection.size === 1 ? 'entry' : 'entries'} from "${collection.name}"? The catalog entries themselves are kept.`
          : ''}
        confirmText={removing ? 'Removing…' : 'Remove'}
        cancelText="Cancel"
        isDangerous
        onConfirm={handleRemoveSelected}
        onCancel={() => { if (!removing) setConfirmRemoveOpen(false); }}
      />

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Delete collection"
        message={collection ? `Delete the "${collection.name}" collection? The catalog entries themselves are kept.` : ''}
        confirmText={deleting ? 'Deleting…' : 'Delete'}
        cancelText="Cancel"
        isDangerous
        onConfirm={handleDelete}
        onCancel={() => { if (!deleting) setConfirmOpen(false); }}
      />

      <Toast message={toastMessage} />
    </Page>
  );
}

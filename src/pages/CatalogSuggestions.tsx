import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { catalogService, SuggestionDifferencesError, SuggestionGoneError, SuggestionInCatalogError, SuggestionNotPublishedError } from '../services/catalogService';
import type { CatalogSuggestionLine, MergeDecisions } from '../services/catalogService';
import { ListSkeleton } from '../components/ListSkeleton';
import { LoadFailed } from '../components/LoadFailed';
import { Page } from '../components/Page';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../contexts/ToastContext';
import { Tag } from '../components/Chip';
import { MergeSuggestionDialog } from '../components/MergeSuggestionDialog';
import { SongName } from '../components/SongName';
import { songLabel } from '../utils/songLabel';
import { Card } from '../components/Card';
import { plural } from '../utils/plural';

// #190 / #212: the curators' queue of songs typed into Songlists and suggested to the Catalog.
// One line per song (identical songs from several users grouped), shown with the latest
// suggestion's Catalog fields. Who suggested it is never shown — only how many users.
const details = (song: CatalogSuggestionLine['song']) =>
  [song.key && `${song.key}${song.mode ? ` ${song.mode.toLowerCase()}` : ''}`, song.bpm && `${song.bpm} BPM`, song.timeSignature]
    .filter(Boolean)
    .join(' · ');

// #230: the song name opens what Review opens (a draft, created if needed), or the published
// entry once the song is in the Catalog — to check it before Merge.
const SONG_LINK = 'block hover:underline disabled:cursor-not-allowed';

// #234 review: Merge refused because the group changed under the curator.
const GROUP_CHANGED = 'The suggestions changed: review them again.';

// The entry form for a line's draft; the suggestion id links the songs when it is published.
const draftPath = (line: CatalogSuggestionLine, catalogUid = line.catalog?.uid) =>
  `/catalog/admin/${catalogUid}?suggestion=${line.id}`;

export default function CatalogSuggestions() {
  const { user } = useAuth();
  const isCurator = !!user?.isCurator;
  const navigate = useNavigate();
  const [suggestions, setSuggestions] = useState<CatalogSuggestionLine[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [toReject, setToReject] = useState<CatalogSuggestionLine | null>(null);
  const [toMerge, setToMerge] = useState<CatalogSuggestionLine | null>(null);
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setSuggestions((await catalogService.getSuggestions()).suggestions);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (isCurator) load();
  }, [isCurator, load]);

  if (!isCurator) {
    return <Navigate to="/" replace />;
  }

  // The three actions share their bookkeeping: one at a time, the success a toast, then the
  // queue reloaded — it may have changed under the curator (an owner opting out meanwhile).
  // `act` returns the success message, or null when it navigated away. A failure's message is
  // returned, for the caller to show where the press was (#379, #352): a toast for Review and a
  // direct Merge, the window for Reject and the Merge dialog. Null: done, or already handled.
  const runAction = async (verb: string, line: CatalogSuggestionLine, act: () => Promise<string | null>): Promise<string | null> => {
    if (busy) return null;
    setBusy(true);
    let failure: string | null = null;
    try {
      const done = await act();
      if (done === null) return null; // left the page
      toast.success(done);
    } catch (err) {
      if (err instanceof SuggestionDifferencesError && err.differences.length > 0 && line.catalog) {
        // The group changed under the curator: decide again, on the values as they are now.
        setToMerge({ ...line, catalog: { ...line.catalog, differences: err.differences } });
        setMergeNotice(GROUP_CHANGED);
      } else {
        const name = `"${songLabel(line.song)}"`;
        failure = err instanceof SuggestionInCatalogError ? `Couldn't ${verb} ${name}: this song is already in the Catalog.`
          : err instanceof SuggestionGoneError ? `Couldn't ${verb} ${name}: this suggestion is no longer waiting.`
            : err instanceof SuggestionNotPublishedError ? `Couldn't ${verb} ${name}: the Catalog entry is no longer published.`
              : err instanceof SuggestionDifferencesError ? GROUP_CHANGED
                : `Couldn't ${verb} ${name}.`;
      }
    }
    await load();
    setBusy(false);
    return failure;
  };
  const toastFailure = (failure: string | null) => { if (failure) toast.error(failure); };

  // #215 / #230 (Review): a pre-filled Catalog draft, opened in the entry form with this line:
  // publishing it there links the suggesters' songs. Nothing is published before that.
  const handleReview = async (line: CatalogSuggestionLine) => toastFailure(await runAction('review', line, async () => {
    const { catalogUid } = await catalogService.acceptSuggestion(line.id);
    navigate(draftPath(line, catalogUid));
    return null;
  }));

  // #214 / #236: the song is already published in the Catalog — Merge ties the line's songs to
  // that entry. Values that differ are decided first, in the Merge dialog (#237).
  const merge = (line: CatalogSuggestionLine, decisions?: MergeDecisions) => runAction('merge', line, async () => {
    const { linked } = await catalogService.mergeSuggestion(line.id, decisions);
    return `"${songLabel(line.song)}" merged into the Catalog entry (${linked} ${plural(linked, 'song')}).`;
  });
  const handleMerge = async (line: CatalogSuggestionLine) => {
    setMergeNotice(null);
    setMergeError(null);
    if (line.catalog?.differences?.length) setToMerge(line);
    else toastFailure(await merge(line));
  };
  const closeMerge = () => {
    setToMerge(null);
    setMergeNotice(null);
    setMergeError(null);
  };
  const handleMergeDecided = async (decisions: MergeDecisions) => {
    if (!toMerge) return;
    const decided = toMerge;
    setMergeNotice(null);
    setMergeError(null);
    const failure = await merge(decided, decisions);
    // A failure stays in the dialog, open for a retry or Cancel — except a group that no longer
    // differs at all: there is nothing left to decide in it, so it closes and the toast says why.
    if (failure === GROUP_CHANGED) { setToMerge(null); toast.error(failure); return; }
    if (failure) { setMergeError(failure); return; }
    // Closed once done — unless the group changed and the dialog was shown again (a new line).
    setToMerge(current => (current === decided ? null : current));
  };

  // #213: the line's songs leave the queue for good; their owners aren't told.
  // #379: a failure rejects, so it shows in the window, which stays open (#352).
  const handleReject = async () => {
    if (!toReject) return;
    const line = toReject;
    const failure = await runAction('reject', line, async () => {
      await catalogService.rejectSuggestion(line.id);
      return `"${songLabel(line.song)}" rejected.`;
    });
    if (failure) {
      setRejectError(failure);
      throw new Error(failure);
    }
    setToReject(null);
  };

  return (
    <Page
      width="wide"
      title="Suggestions"
      description="Songs typed into a Songlist and suggested to the Catalog by their owners. Identical songs are grouped; who suggested them is never shown. Review opens a draft you can correct: nothing is published until you click Publish. Merge combines a suggestion with the Catalog entry that already exists: you accept or reject each different value, then the suggesters' songs are tied to that entry."
    >
      <LoadFailed failed={loadFailed} onRetry={load}>Couldn't load the suggestions.</LoadFailed>
      {!loadFailed && suggestions === null && <ListSkeleton rows={6} />}
      {!loadFailed && suggestions?.length === 0 && (
        <EmptyState>No suggestions waiting.</EmptyState>
      )}
      {!loadFailed && suggestions !== null && suggestions.length > 0 && (
        <Card padding="none" className="overflow-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-surface-muted">
              <tr className="text-left text-text-subtle">
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Song</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Key · BPM · Time</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Suggested by</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Status</th>
                <th scope="col" className="px-inside-md py-inside-sm"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {suggestions.map(line => (
                <tr key={line.id} className="border-t border-border-subtle">
                  <td className="px-inside-md py-inside-sm">
                    {line.catalog ? (
                      <Link
                        to={line.catalog.published ? `/catalog/${line.catalog.uid}` : draftPath(line)}
                        className={SONG_LINK}
                        aria-label={`Open ${songLabel(line.song)}`}
                      >
                        <SongName song={line.song} />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className={`text-left ${SONG_LINK}`}
                        aria-label={`Open ${songLabel(line.song)}`}
                        onClick={() => handleReview(line)}
                        disabled={busy}
                      >
                        <SongName song={line.song} />
                      </button>
                    )}
                  </td>
                  <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap">{details(line.song)}</td>
                  <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap">
                    {line.suggestedBy} {plural(line.suggestedBy, 'user')}
                  </td>
                  <td className="px-inside-md py-inside-sm whitespace-nowrap text-text-muted">
                    {!line.catalog && <Tag>New</Tag>}
                    {line.catalog?.published && <Tag>Already in the Catalog</Tag>}
                    {!!line.catalog?.differences?.length && <> <Tag>Differs from the Catalog</Tag></>}
                    {line.catalog && !line.catalog.published && <Tag>Draft in progress</Tag>}
                  </td>
                  <td className="px-inside-md py-inside-sm whitespace-nowrap">
                    <div className="flex items-center justify-end gap-between-sm">
                      {!line.catalog && (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          aria-label={`Review ${songLabel(line.song)}`}
                          onClick={() => handleReview(line)}
                          disabled={busy}
                        >
                          Review
                        </button>
                      )}
                      {line.catalog && !line.catalog.published && (
                        <Link
                          to={draftPath(line)}
                          className="btn-primary btn-sm"
                          aria-label={`Review ${songLabel(line.song)}`}
                        >
                          Review
                        </Link>
                      )}
                      {line.catalog?.published && (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          aria-label={`Merge ${songLabel(line.song)} into the Catalog entry`}
                          onClick={() => handleMerge(line)}
                          disabled={busy}
                        >
                          Merge
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        aria-label={`Reject ${songLabel(line.song)}`}
                        onClick={() => setToReject(line)}
                        disabled={busy}
                      >
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <MergeSuggestionDialog
        line={toMerge}
        notice={mergeNotice}
        error={mergeError}
        busy={busy}
        onCancel={closeMerge}
        onMerge={handleMergeDecided}
      />
      <ConfirmDialog
        isOpen={toReject !== null}
        title="Reject this suggestion"
        message={toReject ? `Reject "${songLabel(toReject.song)}"? It leaves the queue. The users who suggested it aren't told, and their songs don't change.` : ''}
        confirmText={busy ? 'Rejecting…' : 'Reject'}
        cancelText="Cancel"
        isDangerous
        onConfirm={handleReject}
        onCancel={() => setToReject(null)}
        errorMessage={rejectError}
      />
    </Page>
  );
}

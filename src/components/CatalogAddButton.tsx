import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogService, CatalogNotFoundError } from '../services/catalogService';
import type { CatalogSong } from '../services/catalogService';
import { SongConflictError } from '../services/songService';
import type { Song } from '../services/songService';
import { CATALOG_ENTRY_GONE_MESSAGE } from '../constants/catalogMessages';
import type { AddAsInstrument } from '../hooks/useAddAsInstrument';
import { songLabel } from '../utils/songLabel';
import { cn } from '../utils/cn';
import { useToast } from '../contexts/ToastContext';

// "Add to my songlist" — 3 states (DL-8/DL-11), story 19.4:
//   default  → btn-primary "Add to my songlist"
//   added    → transient green flash "✓ Added"
//   already  → green "✓ Already in your songlist" (clickable → the existing Song)
// Never red, never a disabled-grey failure. The button is a SIBLING of the row/title
// link (never nested in an <a>). Outcomes are announced
// via role="status" (aria-live). A failed add is the red toast (#379, #352); the button stays
// to retry.

// Two heights, like every button (#287): normal on the entry's page, small (`size="sm"`) in a
// list (a Catalog row, a Songlist suggestion). The add button is btn-primary at that size; the
// green states are shaped like it, from the same ingredients (side and block padding, 1 px
// border, text size), NOT the badge pill.
const SHAPE = 'inline-flex items-center justify-center gap-between-sm px-inside-lg border border-transparent rounded-full font-medium motion-safe:transition-colors';
const SIZE = { md: 'py-field-block', sm: 'py-button-sm-block text-sm' } as const;
const ALREADY = 'bg-success-soft text-success-soft-text hover:bg-success-soft-hover';
const ADDED = 'bg-success-solid text-text-on-accent';

export default function CatalogAddButton({
  entry,
  existingSong,
  addAs,
  onAdded,
  knownGone = false,
  onGone,
  size = 'md',
}: {
  entry: CatalogSong;
  existingSong: Song | null;
  addAs: Pick<AddAsInstrument, 'requireChoice'>;
  onAdded?: (song: Song) => void;
  // The page already knows this entry is gone (a bulk add found out). Its songlist link,
  // if any, still wins: the song itself is still there.
  knownGone?: boolean;
  onGone?: (uid: string) => void;
  size?: 'md' | 'sm';
}) {
  const [addedSong, setAddedSong] = useState<Song | null>(null);
  const [duplicateNoLink, setDuplicateNoLink] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const [gone, setGone] = useState(false);

  const savingRef = useRef(false); // synchronous double-click guard (state lags a render)
  const mountedRef = useRef(true);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Re-arm on every (re)mount — including StrictMode's dev mount→cleanup→mount
    // double-invoke, which would otherwise leave mountedRef false and freeze the
    // button on "Adding…" (the success handler + the finally's setSaving(false)
    // are both gated on mountedRef).
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, []);

  const already = existingSong || addedSong;

  const handleAdd = async () => {
    if (savingRef.current) return;
    const chosen = addAs.requireChoice();
    if (!chosen) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const song = await catalogService.addToSonglist(entry.uid, chosen.instrument);
      if (!mountedRef.current) return;
      setFlashing(true);
      flashTimer.current = setTimeout(() => { if (mountedRef.current) setFlashing(false); }, 900);
      setAddedSong(song);
      onAdded?.(song);
    } catch (err) {
      // A plain failure is said even if the row is gone meanwhile: the toast lives above the page.
      const plainFailure = !(err instanceof SongConflictError) && !(err instanceof CatalogNotFoundError);
      if (plainFailure) toast.error(`Couldn't add "${songLabel(entry)}" to your songlist.`); // the button stays: retryable
      if (!mountedRef.current) return;
      if (err instanceof SongConflictError) {
        if (err.existingSong) {
          setAddedSong(err.existingSong);
          onAdded?.(err.existingSong);
        } else {
          setDuplicateNoLink(true);
        }
      } else if (err instanceof CatalogNotFoundError) {
        // Permanent — not retryable. A page that tracks gone entries owns the mark, so its
        // next list load can lift it; without one, the button remembers by itself.
        if (onGone) onGone(entry.uid);
        else setGone(true);
      }
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  };

  if (flashing) {
    return <span role="status" aria-live="polite" className={cn(SHAPE, SIZE[size], ADDED)}>✓ Added</span>;
  }

  if (already) {
    return (
      <Link to={`/songs/${already.uid}`} className={cn(SHAPE, SIZE[size], ALREADY, 'cursor-pointer')}>
        ✓ Already in your songlist
      </Link>
    );
  }

  if (duplicateNoLink) {
    return <span className={cn(SHAPE, SIZE[size], ALREADY)}>✓ Already in your songlist</span>;
  }

  if (gone || knownGone) {
    return <span role="status" className="text-xs text-text-subtle">{CATALOG_ENTRY_GONE_MESSAGE}</span>;
  }

  return (
    <button
      type="button"
      className={cn('btn-primary', size === 'sm' && 'btn-sm')}
      onClick={handleAdd}
      disabled={saving}
      aria-label={`Add "${songLabel(entry)}" to my songlist`}
    >
      {saving ? 'Adding…' : 'Add to my songlist'}
    </button>
  );
}

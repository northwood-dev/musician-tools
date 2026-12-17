import { useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Panel } from './Panel';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from './PlaylistsLoadMessage';
import type { Playlist as SavedPlaylist } from '../services/playlistService';

type Playlist = Pick<SavedPlaylist, 'uid' | 'name' | 'songUids'>;

/**
 * The Songlist's bulk "Add to playlist" action (#364): the button, its panel and the playlists
 * ticked in it. The page opens and closes it (one bulk panel at a time) and runs the add — the
 * page is busy meanwhile, like every Songlist request; it closes the panel once added, and leaves
 * it open with its ticks on a failure.
 */
export function BulkAddToPlaylist({
  open,
  onOpenChange,
  playlists,
  playlistsLoadStatus,
  onRetryPlaylists,
  disabled,
  onAdd,
  anchor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  playlists: Playlist[];
  playlistsLoadStatus: PlaylistsLoadStatus;
  onRetryPlaylists: () => void;
  /** The page is loading or saving: nothing can be sent, and the panel stays put (#38). */
  disabled: boolean;
  onAdd: (playlistUids: string[]) => void;
  /** #362: moved into the selection bar's Actions menu, it opens at the Actions button. */
  anchor?: RefObject<HTMLElement | null>;
}) {
  const close = () => onOpenChange(false);
  // Closes like its ✕ on an outside press or Escape, and like its ✕ not while the page is busy
  // (#38): the Panel brick (Radix Popover, #315) gives the behaviour.
  return (
    <Panel
      open={open}
      onOpenChange={onOpenChange}
      blocked={disabled}
      // #351: a secondary action of the selection bar, stuck at the bottom: it opens upward.
      side="top"
      anchor={anchor}
      trigger={<button type="button" className="btn-secondary" disabled={disabled}>Add to playlist</button>}
      title="Select playlists"
      onClose={close}
      closeDisabled={disabled}
    >
      {playlists.length === 0 && playlistsLoadStatus !== 'loaded' ? (
        <p className="text-sm text-text-subtle">
          <PlaylistsLoadMessage status={playlistsLoadStatus} onRetry={onRetryPlaylists} />
        </p>
      ) : playlists.length === 0 ? (
        <p className="text-sm text-text-subtle">
          No playlists yet.{' '}
          <Link to="/my-playlists" className="text-accent-text hover:underline">Create one</Link>
        </p>
      ) : (
        <PlaylistChoices playlists={playlists} disabled={disabled} onCancel={close} onAdd={onAdd} />
      )}
    </Panel>
  );
}

// The ticks live here, inside the panel's content: it unmounts whenever the panel closes, however
// it closes (✕, Cancel, the other bulk panel opening, the selection emptied), so ticks left in the
// picker never apply to a later, unrelated selection (#33).
function PlaylistChoices({ playlists, disabled, onCancel, onAdd }: {
  playlists: Playlist[];
  disabled: boolean;
  onCancel: () => void;
  onAdd: (playlistUids: string[]) => void;
}) {
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const toggle = (uid: string) => setTicked(prev => {
    const next = new Set(prev);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    return next;
  });

  return (
    <>
      <div className="max-h-48 overflow-y-auto space-y-between-xs mb-between-md">
        {playlists.map(pl => (
          <label
            key={pl.uid}
            className="flex items-center gap-between-md cursor-pointer hover:bg-surface-hover p-inside-xs rounded-sm"
          >
            <input
              type="checkbox"
              checked={ticked.has(pl.uid)}
              onChange={() => toggle(pl.uid)}
              className="cursor-pointer"
            />
            <span className="text-sm text-text">{pl.name}</span>
            <span className="text-xs text-text-subtle">{(pl.songUids || []).length}</span>
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-between-sm">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={disabled}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onAdd(Array.from(ticked))}
          disabled={ticked.size === 0 || disabled}
        >
          Add
        </button>
      </div>
    </>
  );
}

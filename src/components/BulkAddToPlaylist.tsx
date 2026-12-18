import { useEffect, useRef, useState, type RefObject } from 'react';
import { Card } from './Card';
import { Dialog } from './Dialog';
import { FieldError } from './Field';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from './PlaylistsLoadMessage';
import { matchesTyped } from '../utils/comboboxOptions';
import { plural } from '../utils/plural';
import type { Playlist as SavedPlaylist } from '../services/playlistService';

type Playlist = Pick<SavedPlaylist, 'uid' | 'name'>;

/**
 * The Songlist's bulk "Add to playlist" action (#364): the button and the window it opens.
 * #360: a window in the middle of the screen (the same from the button or the Actions menu): a
 * field that filters a list of checkboxes, in a frame of fixed height, and a name matching no
 * playlist offers to create it. Checkboxes, not pills: a pill reads as already saved (the song
 * form's are), and nothing is added before Add. (A type-to-filter field with a floating list was
 * tried, in a panel then in the window: the list covered the rest.) The page opens and closes it
 * (one bulk action at a time), creates a playlist, and runs the add — the page is busy meanwhile,
 * like every Songlist request; it closes the window once added, and leaves it open with its
 * ticks on a failure. A failure is told inside the window: the page behind it is covered.
 */
export function BulkAddToPlaylist({
  open,
  onOpenChange,
  songCount,
  playlists,
  playlistsLoadStatus,
  onRetryPlaylists,
  disabled,
  onAdd,
  onCreate,
  buttonless = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The songs selected: the window's title counts them. */
  songCount: number;
  playlists: Playlist[];
  playlistsLoadStatus: PlaylistsLoadStatus;
  onRetryPlaylists: () => void;
  /** The page is loading or saving: nothing can be sent, and the window stays put (#38). */
  disabled: boolean;
  /** Adds the selection to those playlists: false when it failed (the window says so). */
  onAdd: (playlistUids: string[]) => Promise<boolean>;
  /** Creates an empty playlist of that name: the one created (or the one already named so), or
   *  null when it failed (the window says so). */
  onCreate: (name: string) => Promise<Playlist | null>;
  /** #362: moved into the selection bar's Actions menu: no button of its own, the menu opens it. */
  buttonless?: boolean;
}) {
  const close = () => onOpenChange(false);
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      {!buttonless && (
        <button type="button" className="btn-secondary" onClick={() => onOpenChange(true)} disabled={disabled} aria-haspopup="dialog">
          Add to playlist
        </button>
      )}
      {/* Escape and a click on the backdrop close it like its ✕, and like its ✕ not while the
          page is busy (#38). Focus starts in the filter. */}
      <Dialog
        open={open}
        onClose={close}
        title={`Add ${songCount} ${plural(songCount, 'song')} to playlists`}
        size="md"
        initialFocus={field}
        closeDisabled={disabled}
      >
        <PlaylistPicks
          playlists={playlists}
          playlistsLoadStatus={playlistsLoadStatus}
          onRetryPlaylists={onRetryPlaylists}
          disabled={disabled}
          onCancel={close}
          onAdd={onAdd}
          onCreate={onCreate}
          fieldRef={field}
        />
      </Dialog>
    </>
  );
}

// The ticks live here, inside the window: it unmounts whenever the window closes, however it
// closes (✕, Cancel, Escape, the backdrop, the selection emptied), so playlists left ticked
// never apply to a later, unrelated selection (#33).
function PlaylistPicks({ playlists, playlistsLoadStatus, onRetryPlaylists, disabled, onCancel, onAdd, onCreate, fieldRef }: {
  playlists: Playlist[];
  playlistsLoadStatus: PlaylistsLoadStatus;
  onRetryPlaylists: () => void;
  disabled: boolean;
  onCancel: () => void;
  onAdd: (playlistUids: string[]) => Promise<boolean>;
  onCreate: (name: string) => Promise<Playlist | null>;
  fieldRef: RefObject<HTMLInputElement | null>;
}) {
  const [filter, setFilter] = useState('');
  // In the order ticked. A ticked playlist the filter hides stays ticked (counted below).
  const [ticked, setTicked] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false); // a fast double click must not create twice
  const [failure, setFailure] = useState<string | null>(null);
  // Back to the filter once a request ends: disabled meanwhile, the field lost the focus, and the
  // next name is typed there (#360).
  const busy = disabled || creating;
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) fieldRef.current?.focus();
    wasBusy.current = busy;
  }, [busy, fieldRef]);
  const toggle = (uid: string) => setTicked(prev => (prev.includes(uid) ? prev.filter(p => p !== uid) : [...prev, uid]));

  const typed = filter.trim();
  const shown = playlists.filter(p => matchesTyped(p.name, typed));
  // Create when the name matches no playlist (case aside: the server's lower(name) index).
  const notLoaded = playlists.length === 0 && playlistsLoadStatus !== 'loaded';
  // Not while the list shows the load message: no Create row is offered then.
  const canCreate = !notLoaded && typed !== '' && !playlists.some(p => p.name.trim().toLowerCase() === typed.toLowerCase());

  const create = async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setFailure(null);
    try {
      const created = await onCreate(typed);
      if (created) {
        setTicked(prev => (prev.includes(created.uid) ? prev : [...prev, created.uid]));
        setFilter('');
      } else {
        setFailure("Couldn't create the playlist.");
      }
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const add = async () => {
    setFailure(null);
    if (!(await onAdd(ticked))) setFailure("Couldn't add to the playlists. Try again.");
  };

  return (
    <>
      <input
        ref={fieldRef}
        type="text"
        className="input-base w-full"
        aria-label="Filter or create a playlist"
        placeholder="Filter or create a playlist"
        value={filter}
        onChange={e => setFilter(e.target.value)}
        // Enter creates the playlist typed, when it is offered (the last row).
        onKeyDown={e => { if (e.key === 'Enter' && canCreate && !disabled) { e.preventDefault(); void create(); } }}
        disabled={disabled || creating}
        autoComplete="off"
      />
      {/* A fixed height: the window keeps its size while the filter narrows the list. */}
      <Card tone="nested" padding="none" className="mt-between-sm h-56 overflow-y-auto overflow-x-hidden">
        {/* Room around the rows: the first checkbox clear of the frame's rounded corner. */}
        <div className="py-inside-sm px-inside-md">
          {notLoaded ? (
            <p className="py-inside-xs px-inside-sm text-sm text-text-subtle">
              <PlaylistsLoadMessage status={playlistsLoadStatus} onRetry={onRetryPlaylists} />
            </p>
          ) : (
            <>
              {shown.map(pl => (
                <label
                  key={pl.uid}
                  className="flex items-center gap-between-md cursor-pointer hover:bg-surface-hover py-inside-xs px-inside-sm rounded-md"
                >
                  <input
                    type="checkbox"
                    checked={ticked.includes(pl.uid)}
                    onChange={() => toggle(pl.uid)}
                    disabled={disabled}
                    className="cursor-pointer"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-text">{pl.name}</span>
                </label>
              ))}
              {canCreate && (
                <div className="py-inside-xs px-inside-sm text-sm">
                  <button type="button" className="btn-link" onClick={() => { void create(); }} disabled={disabled || creating}>
                    + Create playlist "{typed}"
                  </button>
                </div>
              )}
              {/* A filter matching no playlist always offers Create: empty is only "none yet". */}
              {playlists.length === 0 && !canCreate && (
                <p className="py-inside-xs px-inside-sm text-sm text-text-subtle">Type a name to create your first playlist</p>
              )}
            </>
          )}
        </div>
      </Card>
      {failure && <FieldError className="mt-between-md">{failure}</FieldError>}
      <div className="mt-between-xl flex items-center justify-between gap-between-md">
        <span className="whitespace-nowrap text-sm text-text-subtle" aria-live="polite">
          {ticked.length > 0 ? `${ticked.length} selected` : ''}
        </span>
        <div className="flex gap-between-sm">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={disabled}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => { void add(); }}
            disabled={ticked.length === 0 || disabled || creating}
            aria-label="Add to playlist"
          >
            {/* On a phone the footer can't hold "Add to playlist" beside Cancel and the count. */}
            <span className="sm:hidden">Add</span>
            <span className="hidden sm:inline">Add to playlist</span>
          </button>
        </div>
      </div>
    </>
  );
}

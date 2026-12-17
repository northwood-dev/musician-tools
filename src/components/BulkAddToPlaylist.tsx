import { useRef, useState, type RefObject } from 'react';
import { Panel } from './Panel';
import { Combobox } from './Combobox';
import { RemovableChip } from './Chip';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from './PlaylistsLoadMessage';
import { playlistPickerOptions } from '../utils/comboboxOptions';
import type { Playlist as SavedPlaylist } from '../services/playlistService';

type Playlist = Pick<SavedPlaylist, 'uid' | 'name' | 'songUids'>;

/**
 * The Songlist's bulk "Add to playlist" action (#364): the button, its panel and the playlists
 * picked in it. #360: picked by typing — the song form's field: the list filters as you type, a
 * pick becomes a pill under the field, a name matching no playlist offers to create it. The page
 * opens and closes it (one bulk panel at a time), creates a playlist, and runs the add — the page
 * is busy meanwhile, like every Songlist request; it closes the panel once added, and leaves it
 * open with its picks on a failure.
 */
export function BulkAddToPlaylist({
  open,
  onOpenChange,
  playlists,
  playlistsLoadStatus,
  onRetryPlaylists,
  disabled,
  onAdd,
  onCreate,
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
  /** Creates an empty playlist of that name: the one created (or the one already named so), or
   *  null when it failed (the page says so). */
  onCreate: (name: string) => Promise<Playlist | null>;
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
      <PlaylistPicks
        playlists={playlists}
        playlistsLoadStatus={playlistsLoadStatus}
        onRetryPlaylists={onRetryPlaylists}
        disabled={disabled}
        onCancel={close}
        onAdd={onAdd}
        onCreate={onCreate}
      />
    </Panel>
  );
}

// The picks live here, inside the panel's content: it unmounts whenever the panel closes, however
// it closes (✕, Cancel, the other bulk panel opening, the selection emptied), so playlists left
// picked never apply to a later, unrelated selection (#33).
function PlaylistPicks({ playlists, playlistsLoadStatus, onRetryPlaylists, disabled, onCancel, onAdd, onCreate }: {
  playlists: Playlist[];
  playlistsLoadStatus: PlaylistsLoadStatus;
  onRetryPlaylists: () => void;
  disabled: boolean;
  onCancel: () => void;
  onAdd: (playlistUids: string[]) => void;
  onCreate: (name: string) => Promise<Playlist | null>;
}) {
  const [text, setText] = useState('');
  // In the order picked.
  const [picked, setPicked] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false); // a fast double Enter must not create twice
  const pick = (uid: string) => setPicked(prev => (prev.includes(uid) ? prev : [...prev, uid]));
  const unpick = (uid: string) => setPicked(prev => prev.filter(p => p !== uid));

  const create = async (name: string) => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      const created = await onCreate(name);
      if (created) { pick(created.uid); setText(''); }
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const byUid = new Map(playlists.map(p => [p.uid, p]));
  return (
    <>
      <Combobox
        aria-label="Playlists to add to"
        // Shorter than the song form's: the panel is 18rem wide.
        placeholder="Search or create a playlist"
        value={text}
        onValueChange={setText}
        options={playlistPickerOptions(playlists, new Set(picked), text)}
        onPick={option => {
          if (option.create) { void create(option.value); return; }
          pick(option.value);
          setText('');
        }}
        openOnFocus
        // Reached only when what matches is already picked (those leave the list): a name
        // matching nothing offers Create instead.
        emptyMessage={<>
          <PlaylistsLoadMessage status={playlistsLoadStatus} onRetry={onRetryPlaylists} />
          {playlistsLoadStatus === 'loaded' && (playlists.length === 0 ? 'Type a name to create your first playlist' : 'Already selected')}
        </>}
        disabled={disabled || creating}
      />
      {picked.length > 0 && (
        <div className="mt-between-sm flex flex-wrap gap-between-sm">
          {picked.map(uid => (
            <RemovableChip key={uid} label={byUid.get(uid)?.name ?? '…'} onRemove={() => unpick(uid)} disabled={disabled} />
          ))}
        </div>
      )}
      <div className="mt-between-md flex justify-end gap-between-sm">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={disabled}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onAdd(picked)}
          disabled={picked.length === 0 || disabled || creating}
        >
          Add
        </button>
      </div>
    </>
  );
}

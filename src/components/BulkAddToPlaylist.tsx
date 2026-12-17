import { useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { Combobox } from './Combobox';
import { RemovableChip } from './Chip';
import { PlaylistsLoadMessage, type PlaylistsLoadStatus } from './PlaylistsLoadMessage';
import { playlistPickerOptions } from '../utils/comboboxOptions';
import { plural } from '../utils/plural';
import type { Playlist as SavedPlaylist } from '../services/playlistService';

type Playlist = Pick<SavedPlaylist, 'uid' | 'name' | 'songUids'>;

/**
 * The Songlist's bulk "Add to playlist" action (#364): the button and the window it opens.
 * #360: a window in the middle of the screen, with room for the song form's field — the list
 * filters as you type, a pick becomes a pill under the field, a name matching no playlist offers
 * to create it. (A panel above the selection bar was tried: its list, floating over the panel,
 * hid the panel's title and was cramped.) The page opens and closes it (one bulk action at a
 * time), creates a playlist, and runs the add — the page is busy meanwhile, like every Songlist
 * request; it closes the window once added, and leaves it open with its picks on a failure.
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
  onAdd: (playlistUids: string[]) => void;
  /** Creates an empty playlist of that name: the one created (or the one already named so), or
   *  null when it failed (the page says so). */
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
          page is busy (#38). Focus starts in the field: its list opens on the playlists. */}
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

// The picks live here, inside the window: it unmounts whenever the window closes, however
// it closes (✕, Cancel, Escape, the selection emptied), so playlists left
// picked never apply to a later, unrelated selection (#33).
function PlaylistPicks({ playlists, playlistsLoadStatus, onRetryPlaylists, disabled, onCancel, onAdd, onCreate, fieldRef }: {
  playlists: Playlist[];
  playlistsLoadStatus: PlaylistsLoadStatus;
  onRetryPlaylists: () => void;
  disabled: boolean;
  onCancel: () => void;
  onAdd: (playlistUids: string[]) => void;
  onCreate: (name: string) => Promise<Playlist | null>;
  fieldRef: React.Ref<HTMLInputElement>;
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
        placeholder="Search, select or create a playlist"
        inputRef={fieldRef}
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
      <div className="mt-between-xl flex justify-end gap-between-sm">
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

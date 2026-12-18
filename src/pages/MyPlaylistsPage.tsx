import { useCallback, useEffect, useState } from 'react';
import { useArtistAliases } from '../hooks/useArtistAliases';
// ...existing code...
import { songSearchMatcher } from '../utils/songSearch';
import { playlistService, type Playlist, type CreatePlaylistDTO } from '../services/playlistService';
import { songService, type Song } from '../services/songService';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError } from '../components/FormError';
import { CloseButton } from '../components/CloseButton';
import { Page } from '../components/Page';
import { EmptyState } from '../components/EmptyState';
import { LoadFailed } from '../components/LoadFailed';
import { ListSkeleton } from '../components/ListSkeleton';
import { songLabel } from '../utils/songLabel';
import { Card } from '../components/Card';
import { Field } from '../components/Field';

const initialPlaylist: CreatePlaylistDTO = {
  name: '',
  description: '',
  songUids: [],
};

function MyPlaylistsPage() {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  // Distinguishes "catalog not loaded yet / load failed" from "song genuinely
  // deleted" — the orphan filter must only hide UIDs once the catalog is known,
  // otherwise a slow/failed getAllSongs would blank out valid playlist songs.
  const [songsLoaded, setSongsLoaded] = useState(false);
  const [form, setForm] = useState<CreatePlaylistDTO>(initialPlaylist);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [page, setPage] = useState<'list' | 'form'>('list');
  const [loading, setLoading] = useState(false);
  // #378: the form's failure shows in it, above its buttons (#352); a delete's in its window.
  const [formError, setFormError] = useState<string | null>(null);
  // #224: a failed load says so in the list (LoadFailed, with Retry), never as an empty list.
  const [loadFailed, setLoadFailed] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteUid, setDeleteUid] = useState<string | null>(null);
  const [songSearch, setSongSearch] = useState<string>('');
  useAuth(); // keep auth context alive; no direct usage here

  const artistAliases = useArtistAliases();

  const loadPlaylists = useCallback(async () => {
    try {
      setLoading(true);
      setLoadFailed(false);
      const data = await playlistService.getAllPlaylists();
      setPlaylists(data);
    } catch (err) {
      setLoadFailed(true);
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const loadSongs = async () => {
      try {
        const data = await songService.getAllSongs();
        setSongs(data);
        setSongsLoaded(true);
      } catch (err) {
        // Leave songsLoaded false: we can't tell orphans from valid songs, so
        // the list falls back to showing the raw UID rather than hiding content
        console.error('Error while loading songs:', err);
      }
    };
    loadPlaylists();
    loadSongs();
  }, [loadPlaylists]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  const handleToggleSong = (songUid: string) => {
    setForm(prevForm => {
      const current = prevForm.songUids || [];
      const updated = current.includes(songUid)
        ? current.filter(uid => uid !== songUid)
        : [...current, songUid];
      return { ...prevForm, songUids: updated };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const payload: CreatePlaylistDTO = {
      ...form,
      songUids: form.songUids || [],
    };

    try {
      setLoading(true);
      setFormError(null);

      if (editingUid !== null) {
        const updatedPlaylist = await playlistService.updatePlaylist(editingUid, payload);
        setPlaylists(playlists.map(p => (p.uid === editingUid ? updatedPlaylist : p)));
        setEditingUid(null);
      } else {
        const newPlaylist = await playlistService.createPlaylist(payload);
        setPlaylists([...playlists, newPlaylist]);
      }

      setForm(initialPlaylist);
      setPage('list');
    } catch (err) {
      setFormError("Couldn't save the playlist. Try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (uid: string) => {
    const playlist = playlists.find(p => p.uid === uid);
    if (playlist) {
      const { uid: _uid, ...rest } = playlist;
      setForm(rest);
      setEditingUid(uid);
      setFormError(null);
      setPage('form');
    }
  };

  const handleDelete = (uid: string) => {
    setDeleteUid(uid);
    setDeleteDialogOpen(true);
  };

  // #378: a failure rejects, so the window shows it and stays open for a retry (#352).
  const handleConfirmDelete = async (uidToDelete: string) => {
    try {
      setLoading(true);
      await playlistService.deletePlaylist(uidToDelete);
      setPlaylists(prev => prev.filter(p => p.uid !== uidToDelete));
      setDeleteDialogOpen(false);
      setDeleteUid(null);
    } finally {
      setLoading(false);
    }
  };

  const getSongTitle = (uid: string): string => {
    const song = songs.find(s => s.uid === uid);
    return song ? songLabel(song) : uid;
  };

  return (
    <div className="min-h-screen text-text">
      <ConfirmDialog
        isOpen={deleteDialogOpen}
        title="Delete playlist"
        message="Are you sure you want to delete this playlist?"
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        errorMessage="Couldn't delete the playlist."
        onConfirm={async () => {
          if (deleteUid) {
            await handleConfirmDelete(deleteUid);
          }
        }}
        onCancel={() => {
          setDeleteDialogOpen(false);
          setDeleteUid(null);
        }}
      />

      {page === 'list' ? (
        <Page
          width="wide"
          title="My playlists"
          description="Organize your songs by mood or practice focus."
          actions={(
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setForm(initialPlaylist);
                setEditingUid(null);
                setSongSearch('');
                setFormError(null);
                setPage('form');
              }}
              disabled={loading}
            >
              Create playlist
            </button>
          )}
          className="space-y-between-xl"
        >

          <Card className="space-y-between-lg">
            <LoadFailed failed={loadFailed} onRetry={loadPlaylists}>Couldn't load your playlists.</LoadFailed>
            {loading ? (
              <ListSkeleton rows={4} label="Loading…" />
            ) : loadFailed ? null : playlists.length === 0 ? (
              <EmptyState>No playlists yet. Create one to get started.</EmptyState>
            ) : (
              <Card padding="none" className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-muted text-text hover:bg-surface-hover">
                      <tr>
                        <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Name</th>
                        <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Description</th>
                        <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Songs</th>
                        <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {playlists.map(playlist => (
                        <tr key={playlist.uid} className="border-b border-border hover:bg-surface-hover">
                          <td className="p-inside-sm align-middle font-medium text-text">{playlist.name}</td>
                          <td className="p-inside-sm align-middle max-w-md whitespace-pre-wrap text-text-muted">{playlist.description || '-'}</td>
                          <td className="p-inside-sm align-middle">
                            {/* Defensive: a deleted song can linger as an orphan UID in
                                songUids (no FK — see Story 5.6). Once the catalog is loaded,
                                hide unresolved UIDs so a raw hash is never rendered (the
                                backend now also strips them). Before load / on load failure,
                                keep them: never blank out valid songs we just can't resolve. */}
                            {(playlist.songUids || []).filter(uid => !songsLoaded || songs.some(s => s.uid === uid)).map(uid => (
                              <div key={uid} className="text-xs text-text-muted">{getSongTitle(uid)}</div>
                            ))}
                          </td>
                          <td className="p-inside-sm align-middle">
                            <div className="flex flex-wrap gap-between-sm">
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={() => handleEdit(playlist.uid)}
                                disabled={loading}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn-danger btn-sm"
                                onClick={() => handleDelete(playlist.uid)}
                                disabled={loading}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </Card>
        </Page>
      ) : (
        <Page width="content" title={editingUid ? 'Edit playlist' : 'Create playlist'}>
          <Card padding="lg" className="space-y-between-xl">
            <form onSubmit={handleSubmit} className="space-y-between-lg">
              <Field label="Name">
                {control => (
                  <input
                    {...control}
                    className="input-base"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    required
                    disabled={loading}
                  />
                )}
              </Field>

              <Field label="Description">
                {control => (
                  <textarea
                    {...control}
                    className="input-base"
                    name="description"
                    value={form.description || ''}
                    onChange={handleChange}
                    rows={2}
                    disabled={loading}
                  />
                )}
              </Field>

              <div>
                <Field label="Songs" className="mb-between-md">
                  {control => (
                    <div className="relative mt-between-xs">
                      <input
                        {...control}
                        type="text"
                        placeholder="Search songs…"
                        value={songSearch}
                        onChange={(e) => setSongSearch(e.target.value)}
                        className="input-base w-full pr-tap-target"
                        disabled={loading}
                      />
                      {songSearch && (
                        <CloseButton label="Clear search" onClick={() => setSongSearch('')} disabled={loading} className="absolute right-1 top-1/2 -translate-y-1/2" />
                      )}
                    </div>
                  )}
                </Field>
                <Card padding="none" className="max-h-96 overflow-y-auto">
                  {songs.length === 0 ? (
                    <p className="p-inside-md text-sm text-text-muted">No songs available. Create songs first.</p>
                  ) : (
                    <div className="space-y-between-sm p-inside-md">
                      {songs.filter(songSearchMatcher(songSearch, artistAliases)).sort((a, b) => {
                        const aDisplay = songLabel(a).toLowerCase();
                        const bDisplay = songLabel(b).toLowerCase();
                        return aDisplay.localeCompare(bDisplay);
                      }).map(song => (
                        <label key={song.uid} className="flex items-center gap-between-sm p-inside-sm hover:bg-surface-hover rounded-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={(form.songUids || []).includes(song.uid)}
                            onChange={() => handleToggleSong(song.uid)}
                            disabled={loading}
                          />
                          <span className="text-sm text-text">{songLabel(song)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <FormError message={formError} />

              <div className="flex flex-col sm:flex-row gap-between-sm">
                <button
                  type="button"
                  className="btn-secondary flex-1 justify-center"
                  onClick={() => {
                    setForm(initialPlaylist);
                    setEditingUid(null);
                    setSongSearch('');
                    setPage('list');
                  }}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary flex-1 justify-center"
                  disabled={loading}
                >
                  {editingUid ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </Card>
        </Page>
      )}
    </div>
  );
}

export default MyPlaylistsPage;

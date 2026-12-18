// #56, #90: an empty playlist list can mean "none yet", "still loading" or "failed to load".
export type PlaylistsLoadStatus = 'loading' | 'failed' | 'loaded';

/**
 * What the song form's picker, the Songlist's Add to playlist window and its "Filter by playlist"
 * (#370) say while the playlists load or after they failed, with the same words in all three. Once loaded it says nothing: each place has
 * its own message for an empty list.
 */
export function PlaylistsLoadMessage({ status, onRetry }: { status: PlaylistsLoadStatus; onRetry: () => void }) {
  if (status === 'loading') return <>Loading playlists…</>;
  if (status === 'failed') {
    return (
      <>
        Couldn't load your playlists{' '}
        <button
          type="button"
          className="btn-link"
          onClick={onRetry}
        >
          Retry
        </button>
      </>
    );
  }
  return null;
}

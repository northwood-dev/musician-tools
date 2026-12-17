import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROUTER_FUTURE } from '../routerFuture';
import { useState } from 'react';
import { BulkAddToPlaylist } from './BulkAddToPlaylist';
import type { PlaylistsLoadStatus } from './PlaylistsLoadMessage';

// #364: the Songlist's bulk Add to playlist, out of SongsList. The page tests
// (SongsBulkPlaylistPicker) cover it in place; these pin the component's own contract.
const PLAYLISTS = [
  { uid: 'p1', name: 'Warmups', songUids: ['a', 'b'] },
  { uid: 'p2', name: 'Gig set', songUids: [] },
];

function Harness({ onAdd = () => {}, disabled = false, playlists = PLAYLISTS, status = 'loaded' as PlaylistsLoadStatus }: {
  onAdd?: (uids: string[]) => void; disabled?: boolean; playlists?: typeof PLAYLISTS; status?: PlaylistsLoadStatus;
}) {
  const [open, setOpen] = useState(false);
  return (
    <MemoryRouter future={ROUTER_FUTURE}>
      <BulkAddToPlaylist
        open={open}
        onOpenChange={setOpen}
        playlists={playlists}
        playlistsLoadStatus={status}
        onRetryPlaylists={() => {}}
        disabled={disabled}
        onAdd={onAdd}
      />
    </MemoryRouter>
  );
}

const openPanel = () => fireEvent.click(screen.getByRole('button', { name: 'Add to playlist' }));
const box = (name: string) => screen.getByRole('checkbox', { name: new RegExp(name) });

test('hands the ticked playlists to the page; Add waits for a tick', () => {
  const onAdd = jest.fn();
  render(<Harness onAdd={onAdd} />);
  openPanel();
  const add = screen.getByRole('button', { name: 'Add' });
  expect(add).toBeDisabled();
  fireEvent.click(box('Gig set'));
  fireEvent.click(box('Warmups'));
  fireEvent.click(add);
  expect(onAdd).toHaveBeenCalledWith(['p2', 'p1']);
});

test('ticks go with the panel: reopened, it is blank (#33)', () => {
  render(<Harness />);
  openPanel();
  fireEvent.click(box('Warmups'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText('Select playlists')).not.toBeInTheDocument();
  openPanel();
  expect(box('Warmups')).not.toBeChecked();
});

test('the page busy: nothing can be opened, sent or cancelled (#38)', () => {
  const { rerender } = render(<Harness />);
  openPanel();
  fireEvent.click(box('Warmups'));
  rerender(<Harness disabled />);
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Add to playlist' })).toBeDisabled();
  expect(box('Warmups')).toBeChecked();
});

test('no playlists yet: a link to create one', () => {
  render(<Harness playlists={[]} />);
  openPanel();
  expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/my-playlists');
});

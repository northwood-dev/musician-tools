import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { BulkAddToPlaylist } from './BulkAddToPlaylist';
import type { PlaylistsLoadStatus } from './PlaylistsLoadMessage';

// #364 / #360: the Songlist's bulk Add to playlist — playlists picked by typing, as pills. The
// page tests (SongsBulkPlaylistPicker) cover it in place; these pin the component's own contract.
type P = { uid: string; name: string; songUids: string[] };
const PLAYLISTS: P[] = [
  { uid: 'p1', name: 'Warmups', songUids: ['a', 'b'] },
  { uid: 'p2', name: 'Gig set', songUids: [] },
];

function Harness({ onAdd = () => {}, onCreate = async () => null, disabled = false, playlists = PLAYLISTS, status = 'loaded' as PlaylistsLoadStatus }: {
  onAdd?: (uids: string[]) => void; onCreate?: (name: string) => Promise<P | null>;
  disabled?: boolean; playlists?: P[]; status?: PlaylistsLoadStatus;
}) {
  const [open, setOpen] = useState(false);
  return (
    <BulkAddToPlaylist
      open={open}
      onOpenChange={setOpen}
      playlists={playlists}
      playlistsLoadStatus={status}
      onRetryPlaylists={() => {}}
      disabled={disabled}
      onAdd={onAdd}
      onCreate={onCreate}
    />
  );
}

const field = () => screen.getByRole('combobox', { name: 'Playlists to add to' });
const pill = (name: string) => screen.queryByRole('button', { name: `Remove ${name}` });
const setup = async (ui: React.ReactElement) => {
  const user = userEvent.setup();
  const view = render(ui);
  await user.click(screen.getByRole('button', { name: 'Add to playlist' }));
  return { user, ...view };
};

test('picked by typing: a pick becomes a pill and leaves the list; Add hands the picks in order', async () => {
  const onAdd = jest.fn();
  const { user } = await setup(<Harness onAdd={onAdd} />);
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  await user.type(field(), 'gig');
  expect(screen.queryByRole('option', { name: 'Warmups' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: 'Gig set' }));
  expect(pill('Gig set')).toBeInTheDocument();
  expect(field()).toHaveValue('');
  await user.click(field());
  expect(screen.queryByRole('option', { name: 'Gig set' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: 'Warmups' }));
  await user.click(screen.getByRole('button', { name: 'Add' }));
  expect(onAdd).toHaveBeenCalledWith(['p2', 'p1']);
});

test("a pill's ✕ puts the playlist back in the list", async () => {
  const { user } = await setup(<Harness />);
  await user.click(field());
  await user.click(screen.getByRole('option', { name: 'Warmups' }));
  await user.click(pill('Warmups')!);
  expect(pill('Warmups')).not.toBeInTheDocument();
  await user.click(field());
  expect(screen.getByRole('option', { name: 'Warmups' })).toBeInTheDocument();
});

test('a name matching no playlist offers to create it; created, it arrives as a pill', async () => {
  const onCreate = jest.fn(async (name: string) => ({ uid: 'p9', name, songUids: [] as string[] }));
  function WithCreated() {
    const [playlists, setPlaylists] = useState(PLAYLISTS);
    return <Harness playlists={playlists} onCreate={async name => { const c = await onCreate(name); setPlaylists(p => [c, ...p]); return c; }} />;
  }
  const { user } = await setup(<WithCreated />);
  await user.type(field(), '  Jazz night ');
  await user.click(screen.getByRole('option', { name: 'Create playlist "Jazz night"' }));
  expect(onCreate).toHaveBeenCalledWith('Jazz night');
  expect(await screen.findByRole('button', { name: 'Remove Jazz night' })).toBeInTheDocument();
  expect(field()).toHaveValue('');
});

test('a name already used (case aside) offers no Create', async () => {
  const { user } = await setup(<Harness />);
  await user.type(field(), 'warmups');
  expect(screen.getByRole('option', { name: 'Warmups' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /Create playlist/ })).not.toBeInTheDocument();
});

test('a create that failed adds no pill and keeps the text to try again', async () => {
  const { user } = await setup(<Harness onCreate={async () => null} />);
  await user.type(field(), 'Jazz');
  await user.click(screen.getByRole('option', { name: 'Create playlist "Jazz"' }));
  expect(pill('Jazz')).not.toBeInTheDocument();
  expect(field()).toHaveValue('Jazz');
});

test('picks go with the panel: reopened, it is blank (#33)', async () => {
  const { user } = await setup(<Harness />);
  await user.click(field());
  await user.click(screen.getByRole('option', { name: 'Warmups' }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText('Select playlists')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add to playlist' }));
  expect(pill('Warmups')).not.toBeInTheDocument();
});

test('Escape in the field closes its list first, then the panel; the picks stay meanwhile', async () => {
  const { user } = await setup(<Harness />);
  await user.click(field());
  await user.click(screen.getByRole('option', { name: 'Warmups' }));
  await user.type(field(), 'gig');
  expect(field()).toHaveAttribute('aria-expanded', 'true');
  await user.keyboard('{Escape}');
  expect(screen.getByText('Select playlists')).toBeInTheDocument();
  expect(pill('Warmups')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByText('Select playlists')).not.toBeInTheDocument();
});

test('the page busy: nothing can be sent, cancelled or unpicked (#38)', async () => {
  function Toggle() {
    const [busy, setBusy] = useState(false);
    return <><button type="button" onClick={() => setBusy(true)}>busy</button><Harness disabled={busy} /></>;
  }
  const { user } = await setup(<Toggle />);
  await user.click(field());
  await user.click(screen.getByRole('option', { name: 'Warmups' }));
  // The page turns busy (a click outside would close the panel: set it as the page does).
  await user.click(screen.getByRole('button', { name: 'busy' }));
  expect(screen.getByText('Select playlists')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  expect(pill('Warmups')).toBeDisabled();
  expect(field()).toBeDisabled();
});

test('no playlists yet: the list invites to type a name', async () => {
  const { user } = await setup(<Harness playlists={[]} />);
  await user.click(field());
  expect(screen.getByText('Type a name to create your first playlist')).toBeInTheDocument();
});

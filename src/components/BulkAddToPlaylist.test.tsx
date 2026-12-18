import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { BulkAddToPlaylist } from './BulkAddToPlaylist';
import type { PlaylistsLoadStatus } from './PlaylistsLoadMessage';

// #364 / #360: the Songlist's bulk Add to playlist — a window with a filter over a list of
// checkboxes. The page tests (SongsBulkPlaylistPicker) cover it in place; these pin the component's own contract.
type P = { uid: string; name: string; songUids: string[] };
const PLAYLISTS: P[] = [
  { uid: 'p1', name: 'Warmups', songUids: ['a', 'b'] },
  { uid: 'p2', name: 'Gig set', songUids: [] },
];

function Harness({ onAdd = async () => true, onCreate = async () => null, disabled = false, playlists = PLAYLISTS, status = 'loaded' as PlaylistsLoadStatus }: {
  onAdd?: (uids: string[]) => Promise<boolean>; onCreate?: (name: string) => Promise<P | null>;
  disabled?: boolean; playlists?: P[]; status?: PlaylistsLoadStatus;
}) {
  const [open, setOpen] = useState(false);
  return (
    <BulkAddToPlaylist
      open={open}
      onOpenChange={setOpen}
      songCount={2}
      playlists={playlists}
      playlistsLoadStatus={status}
      onRetryPlaylists={() => {}}
      disabled={disabled}
      onAdd={onAdd}
      onCreate={onCreate}
    />
  );
}

const theWindow = () => screen.queryByRole('dialog', { name: 'Add 2 songs to playlists' });
const inWindow = () => within(theWindow()!);
const filter = () => inWindow().getByRole('textbox', { name: 'Filter or create a playlist' });
const box = (name: string) => inWindow().queryByRole('checkbox', { name: new RegExp(`^${name}`) }) as HTMLInputElement | null;
const addButton = () => inWindow().getByRole('button', { name: 'Add to playlist' });
const setup = async (ui: React.ReactElement) => {
  const user = userEvent.setup();
  render(ui);
  await user.click(screen.getByRole('button', { name: 'Add to playlist' }));
  return { user };
};

test('opens a window named for the songs, focus in the filter, every playlist listed', async () => {
  await setup(<Harness />);
  expect(theWindow()).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Add to playlist' })[0]).toHaveAttribute('aria-haspopup', 'dialog');
  expect(filter()).toHaveFocus();
  expect(box('Warmups')).toBeInTheDocument();
  expect(inWindow().queryByText(/\d songs?$/)).toBeNull(); // no song count: a grey "0" read as confusing (#360)
  expect(addButton()).toBeDisabled(); // nothing ticked yet
});

test('ticked playlists are counted and handed to Add in the order ticked', async () => {
  const onAdd = jest.fn(async (_uids: string[]) => true);
  const { user } = await setup(<Harness onAdd={onAdd} />);
  await user.click(box('Gig set')!);
  await user.click(box('Warmups')!);
  expect(inWindow().getByText('2 selected')).toBeInTheDocument();
  await user.click(addButton());
  expect(onAdd).toHaveBeenCalledWith(['p2', 'p1']);
});

test('the filter narrows the list; a ticked playlist it hides stays ticked and counted', async () => {
  const onAdd = jest.fn(async (_uids: string[]) => true);
  const { user } = await setup(<Harness onAdd={onAdd} />);
  await user.click(box('Warmups')!);
  await user.type(filter(), 'gig');
  expect(box('Warmups')).toBeNull();
  expect(box('Gig set')).toBeInTheDocument();
  expect(inWindow().getByText('1 selected')).toBeInTheDocument();
  await user.click(addButton());
  expect(onAdd).toHaveBeenCalledWith(['p1']);
});

test('a name matching no playlist offers to create it; created, it arrives ticked and the filter clears', async () => {
  const created = { uid: 'p9', name: 'Jazz', songUids: [] };
  const onCreate = jest.fn(async (_name: string) => created);
  const onAdd = jest.fn(async (_uids: string[]) => true);
  function WithCreate() {
    const [playlists, setPlaylists] = useState(PLAYLISTS);
    return <Harness onAdd={onAdd} playlists={playlists} onCreate={async name => { const p = await onCreate(name); setPlaylists(prev => [...prev, p]); return p; }} />;
  }
  const { user } = await setup(<WithCreate />);
  await user.type(filter(), 'Jazz');
  await user.click(inWindow().getByRole('button', { name: '+ Create playlist "Jazz"' }));
  expect(onCreate).toHaveBeenCalledWith('Jazz');
  expect(filter()).toHaveValue('');
  expect(box('Jazz')!.checked).toBe(true);
  await user.click(addButton());
  expect(onAdd).toHaveBeenCalledWith(['p9']);
});

test('Enter in the filter creates the playlist typed', async () => {
  const onCreate = jest.fn(async (_name: string) => null);
  const { user } = await setup(<Harness onCreate={onCreate} />);
  await user.type(filter(), 'Jazz{Enter}');
  expect(onCreate).toHaveBeenCalledWith('Jazz');
});

test('a name already used (case aside) offers no Create', async () => {
  const { user } = await setup(<Harness />);
  await user.type(filter(), 'warmups');
  expect(inWindow().queryByRole('button', { name: /Create playlist/ })).toBeNull();
  expect(box('Warmups')).toBeInTheDocument();
});

test('a create that failed says so in the window, ticks nothing and keeps the text to try again', async () => {
  const { user } = await setup(<Harness onCreate={async () => null} />);
  await user.type(filter(), 'Jazz');
  await user.click(inWindow().getByRole('button', { name: '+ Create playlist "Jazz"' }));
  // In the window: a toast or the page's banner would sit under it (#360).
  expect(inWindow().getByRole('alert')).toHaveTextContent("Couldn't create the playlist.");
  expect(filter()).toHaveValue('Jazz');
  expect(inWindow().queryByText(/selected/)).toBeNull();
});

test('an add that failed says so in the window and keeps the ticks', async () => {
  const { user } = await setup(<Harness onAdd={async () => false} />);
  await user.click(box('Warmups')!);
  await user.click(addButton());
  expect(inWindow().getByRole('alert')).toHaveTextContent("Couldn't add to the playlists. Try again.");
  expect(box('Warmups')!.checked).toBe(true);
});

test('after a create, focus is back in the filter: the next name can be typed (#360)', async () => {
  function WithCreate() {
    const [playlists, setPlaylists] = useState(PLAYLISTS);
    return <Harness playlists={playlists} onCreate={async name => { const p = { uid: `new-${name}`, name, songUids: [] }; setPlaylists(prev => [...prev, p]); return p; }} />;
  }
  const { user } = await setup(<WithCreate />);
  await user.type(filter(), 'Jazz{Enter}');
  expect(box('Jazz')!.checked).toBe(true);
  expect(filter()).toHaveFocus();
  await user.keyboard('Rock{Enter}');
  expect(box('Rock')!.checked).toBe(true);
});

test('while the list shows the load message, Enter creates nothing (no Create row is offered)', async () => {
  const onCreate = jest.fn(async (_name: string) => null);
  const { user } = await setup(<Harness playlists={[]} status="failed" onCreate={onCreate} />);
  await user.type(filter(), 'Jazz{Enter}');
  expect(inWindow().queryByRole('button', { name: /Create playlist/ })).toBeNull();
  expect(onCreate).not.toHaveBeenCalled();
});

test('ticks go with the window: reopened, it is blank (#33)', async () => {
  const { user } = await setup(<Harness />);
  await user.click(box('Warmups')!);
  await user.click(inWindow().getByRole('button', { name: 'Cancel' }));
  expect(theWindow()).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add to playlist' }));
  expect(box('Warmups')!.checked).toBe(false);
});

test('the page busy: nothing can be sent, cancelled, closed or ticked (#38)', async () => {
  render(<BulkAddToPlaylist open onOpenChange={() => {}} songCount={2} playlists={PLAYLISTS} playlistsLoadStatus="loaded"
    onRetryPlaylists={() => {}} disabled onAdd={async () => true} onCreate={async () => null} />);
  expect(addButton()).toBeDisabled();
  expect(inWindow().getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(inWindow().getByRole('button', { name: 'Close' })).toBeDisabled();
  expect(box('Warmups')).toBeDisabled();
});

test('no playlists yet: the list invites to type a name', async () => {
  await setup(<Harness playlists={[]} />);
  expect(inWindow().getByText('Type a name to create your first playlist')).toBeInTheDocument();
});

test('from the Actions menu (buttonless): no button of its own', () => {
  render(<BulkAddToPlaylist open={false} onOpenChange={() => {}} songCount={1} playlists={PLAYLISTS} playlistsLoadStatus="loaded"
    onRetryPlaylists={() => {}} disabled={false} onAdd={async () => true} onCreate={async () => null} buttonless />);
  expect(screen.queryByRole('button', { name: 'Add to playlist' })).toBeNull();
});

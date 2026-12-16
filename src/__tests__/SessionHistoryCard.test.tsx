import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SessionHistoryCard } from '../components/SessionHistoryCard';
import type { LiveNames } from '../utils/liveNames';
import type { PracticeSession } from '../services/practiceSessionService';
import { ROUTER_FUTURE } from '../routerFuture';

function makeSession(items: PracticeSession['items']): PracticeSession {
  return { uid: 's1', date: '2026-06-21', instrumentType: 'Guitar', items };
}

function renderCard(session: PracticeSession, liveNames: Partial<LiveNames> = {}) {
  return render(
    <MemoryRouter future={ROUTER_FUTURE}>
      <ul>
        <SessionHistoryCard session={session} liveNames={{ songs: new Map(), topics: new Map(), ...liveNames }} />
      </ul>
    </MemoryRouter>
  );
}

test('a song entry links to its edit form; a topic entry links to its row in My topics', () => {
  renderCard(makeSession([
    { uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child', minutes: 10 },
    { uid: 'i2', sessionUid: 's1', topicUid: 't1', label: 'Pentatonic scale' },
  ]));

  const songLink = screen.getByRole('link', { name: 'Sweet Child' });
  expect(songLink).toHaveAttribute('href', '/songs/song-1'); // story 18.2: deep-link to the song route

  // #16: a topic opens My topics with its row in edit mode.
  expect(screen.getByRole('link', { name: 'Pentatonic scale' })).toHaveAttribute('href', '/my-topics?edit=t1');
});

test('the whole "Artist — Title" is a single link to the song edit form', () => {
  renderCard(
    makeSession([{ uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child' }]),
    { songs: new Map([['song-1', { title: 'Sweet Child', artist: "Guns N' Roses" }]]) },
  );

  // Artist and title are both inside one link (navigation is by songUid, not the title).
  const link = screen.getByRole('link', { name: "Guns N' Roses — Sweet Child" });
  expect(link).toHaveAttribute('href', '/songs/song-1'); // story 18.2: deep-link to the song route
});

test('#5: an orphan entry keeps its label, greyed, with a "deleted" badge and no link', () => {
  renderCard(makeSession([
    { uid: 'i1', sessionUid: 's1', songUid: null, topicUid: null, label: 'Autumn Leaves', minutes: 10 },
  ]));

  expect(screen.getByText('Autumn Leaves')).toHaveClass('text-text-placeholder');
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.getByText('deleted')).toHaveAttribute('title', 'This item was deleted');
});

test('#5: song and topic entries that still exist carry no "deleted" badge', () => {
  renderCard(makeSession([
    { uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child' },
    { uid: 'i2', sessionUid: 's1', topicUid: 't1', label: 'Pentatonic scale' },
  ]));

  expect(screen.queryByText('deleted')).not.toBeInTheDocument();
  expect(screen.getByText('Pentatonic scale')).not.toHaveClass('text-text-placeholder');
});

test('#13: an entry whose song still exists shows the live artist and title, not the snapshot', () => {
  renderCard(
    makeSession([
      { uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child' },
      { uid: 'i2', sessionUid: 's1', songUid: null, topicUid: null, label: 'Autumn Leaves' },
    ]),
    { songs: new Map([['song-1', { title: "Sweet Child O' Mine", artist: "Guns N' Roses" }]]) },
  );

  // Renamed song: current names everywhere, no mixed "new artist - old title".
  expect(screen.getByRole('link', { name: "Guns N' Roses — Sweet Child O' Mine" })).toHaveAttribute('href', '/songs/song-1');
  expect(screen.queryByText('Sweet Child')).not.toBeInTheDocument();
  // Orphan: no live song left, the snapshot label stays, greyed, badged.
  expect(screen.getByText('Autumn Leaves')).toHaveClass('text-text-placeholder');
  expect(screen.getByText('deleted')).toBeInTheDocument();
});

test('#16: an entry whose topic still exists shows its live name, linked; an orphan stays unlinked', () => {
  renderCard(
    makeSession([
      { uid: 'i1', sessionUid: 's1', topicUid: 't1', label: 'Penta' },
      { uid: 'i2', sessionUid: 's1', songUid: null, topicUid: null, label: 'Arpeggios' },
    ]),
    { topics: new Map([['t1', 'Pentatonic scale']]) },
  );

  // Renamed topic: the live name, never the snapshot.
  expect(screen.getByRole('link', { name: 'Pentatonic scale' })).toHaveAttribute('href', '/my-topics?edit=t1');
  expect(screen.queryByText('Penta')).not.toBeInTheDocument();
  // Orphan: snapshot name, greyed, badged, no link.
  expect(screen.getByText('Arpeggios')).toHaveClass('text-text-placeholder');
  expect(screen.getByRole('link', { name: 'Pentatonic scale' })).not.toHaveTextContent('Arpeggios');
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

// #296: a session card is a plain nested Card, with the brick's default padding (20 px), not a
// hand-made 12 px one.
test('a session card is a nested Card with the default padding and none of its own', () => {
  renderCard(makeSession([]));
  const card = screen.getByRole('listitem');
  expect(card).toHaveClass('bg-surface-nested', 'p-inside-lg');
  expect(card).not.toHaveClass('p-inside-md');
});

// #353: an entry's minutes are counted in proper English.
test.each([
  [1, 'played during 1 minute'],
  [2, 'played during 2 minutes'],
])('%i of play reads "%s"', (minutes, text) => {
  renderCard(makeSession([{ uid: 'i1', sessionUid: 's1', songUid: 'song-1', label: 'Sweet Child', minutes }]));
  expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
});

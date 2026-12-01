// #247 — the one-off durations script. The database is replaced by an in-memory store with the
// same interface as the real one (the real store's SQL is checked by hand on the dev Postgres,
// see the PR), and Deezer by a fake fetch. Tests go through the phases and the argument parser
// only: what gets written, what gets skipped and why, what the report counts.
const { parseArgs, writeRefusal } = require('../scripts/fill-durations');

describe('writeRefusal — the host decides, not NODE_ENV', () => {
  it('a dry-run is never refused', () => {
    expect(writeRefusal('db.example.supabase.co', { apply: false, allowRemote: false })).toBeNull();
  });
  it('writing to a local database is allowed', () => {
    expect(writeRefusal('localhost', { apply: true, allowRemote: false })).toBeNull();
  });
  it('writing to a remote database is refused without --allow-remote', () => {
    expect(writeRefusal('aws-1-eu-west-1.pooler.supabase.com', { apply: true, allowRemote: false })).toMatch(/REFUS.*DISTANTE.*--allow-remote/s);
  });
  it('and allowed with it', () => {
    expect(writeRefusal('aws-1-eu-west-1.pooler.supabase.com', { apply: true, allowRemote: true })).toBeNull();
  });
});

describe('parseArgs — never guess what the operator meant', () => {
  it('reads the phase and defaults to a dry-run', () => {
    expect(parseArgs(['--phase=catalog'])).toEqual({ phase: 'catalog', apply: false, allowRemote: false });
  });

  it('reads --apply and --allow-remote', () => {
    expect(parseArgs(['--phase=copies', '--apply', '--allow-remote']))
      .toEqual({ phase: 'copies', apply: true, allowRemote: true });
  });

  it('refuses a missing phase: each phase is run on purpose, in order', () => {
    expect(() => parseArgs(['--apply'])).toThrow(/--phase=catalog\|copies\|sessions/);
  });

  it('refuses an unknown phase', () => {
    expect(() => parseArgs(['--phase=catalogs'])).toThrow(/Phase inconnue/);
  });

  it('refuses an unknown argument', () => {
    expect(() => parseArgs(['--phase=catalog', '--aply'])).toThrow(/Argument non reconnu : --aply/);
  });

  it('refuses a repeated phase', () => {
    expect(() => parseArgs(['--phase=catalog', '--phase=copies'])).toThrow(/plusieurs fois/);
  });
});

// --- In-memory store: the same interface as the real one, the same "only empty values" rules.
// A Catalog entry's version stands for its last-update date: a copy is up to date when its
// synced-at stamp has reached it. `sameOnceFilled` stands for the SQL comparison of every
// compared field (#236), the copy's duration taken as filled.
function fakeStore({ catalog = [], songs = [], items = [], plays = [] } = {}) {
  const writes = [];
  const entryOf = song => catalog.find(c => c.uid === song.catalogUid);
  return {
    writes,
    catalog, songs, items, plays,
    async catalogWithoutDuration() {
      return catalog.filter(c => c.durationSeconds == null)
        .map(({ uid, artist, title, streamingLinks }) => ({ uid, artist, title, streamingLinks }));
    },
    async emptyCopiesOf(catalogUid) {
      return songs.filter(s => s.catalogUid === catalogUid && s.durationSeconds == null)
        .map(s => ({ uid: s.uid, upToDate: s.syncedAt >= entryOf(s).version, sameOnceFilled: s.sameOnceFilled }));
    },
    // The entry and its empty copies, together or not at all.
    async setCatalogDuration(uid, seconds, copies) {
      const entry = catalog.find(c => c.uid === uid && c.durationSeconds == null);
      if (!entry) return false;
      entry.durationSeconds = seconds;
      entry.version += 1;
      for (const { uid: songUid, stamp } of copies) {
        const song = songs.find(s => s.uid === songUid && s.durationSeconds == null);
        if (!song) continue;
        song.durationSeconds = seconds;
        if (stamp) song.syncedAt = entry.version;
      }
      writes.push(['catalog', uid, seconds, copies]);
      return true;
    },
    async copiesWithoutDuration() {
      return songs.filter(s => s.durationSeconds == null && entryOf(s) && entryOf(s).durationSeconds != null)
        .map(s => ({ uid: s.uid, artist: s.artist, title: s.title, seconds: entryOf(s).durationSeconds }));
    },
    // Every song entry with no minutes, with the song's duration, the number of Mark as played
    // plays linked to it, and the number of plays the Sessions page created with it (an entry
    // added by hand there gets one, at noon, with no instrument).
    async sessionEntriesWithoutMinutes() {
      return items.filter(i => i.songUid && i.minutes == null).map(i => {
        const song = songs.find(s => s.uid === i.songUid);
        return {
          uid: i.uid, artist: song.artist, title: song.title, durationSeconds: song.durationSeconds,
          plays: plays.filter(p => p.sessionItemUid === i.uid && !p.fromJournal).length,
          journalPlays: plays.filter(p => p.sessionItemUid === i.uid && p.fromJournal).length,
        };
      });
    },
    async setEntryMinutes(uid, minutes) {
      const item = items.find(i => i.uid === uid && i.minutes == null);
      if (!item) return false;
      item.minutes = minutes;
      writes.push(['entry', uid, minutes]);
      return true;
    },
    async fillCopy(uid) {
      const song = songs.find(s => s.uid === uid && s.durationSeconds == null);
      if (!song) return false;
      song.durationSeconds = entryOf(song).durationSeconds;
      writes.push(['copy', uid, song.durationSeconds]);
      return true;
    },
  };
}

const deezerLinks = id => [
  { label: 'YouTube', url: 'https://www.youtube.com/watch?v=x' },
  { label: 'Deezer', url: `https://www.deezer.com/track/${id}` },
];

// Fake Deezer: track id → the API's JSON answer (or a thrown network error).
function fakeDeezer(tracks) {
  const calls = [];
  const fetchTrack = async id => {
    calls.push(id);
    const answer = tracks[id];
    if (answer instanceof Error) throw answer;
    return answer || { error: { type: 'DataException', message: 'no data', code: 800 } };
  };
  return { fetchTrack, calls };
}

const { runCatalogPhase } = require('../scripts/fill-durations');

describe('phase catalog — the reference recording’s duration, from its Deezer link', () => {
  const entry = over => ({
    uid: 'c1', artist: 'Pixies', title: 'Where Is My Mind?', durationSeconds: null, version: 5,
    streamingLinks: deezerLinks('3135556'), ...over,
  });
  const track = { id: 3135556, title: 'Where Is My Mind?', duration: 229, artist: { name: 'Pixies' } };

  it('dry-run: shows the duration found and writes nothing', async () => {
    const store = fakeStore({ catalog: [entry()] });
    const report = await runCatalogPhase({ store, ...fakeDeezer({ 3135556: track }), apply: false });
    expect(report.rows).toEqual([{
      artist: 'Pixies', title: 'Where Is My Mind?', trackId: '3135556',
      deezer: 'Pixies — Where Is My Mind?', seconds: 229, copies: 0, banners: 0, status: 'filled',
    }]);
    expect(report.filled).toBe(1);
    expect(store.writes).toEqual([]);
    expect(store.catalog[0].durationSeconds).toBeNull();
  });

  it('--apply: writes the duration on the entry', async () => {
    const store = fakeStore({ catalog: [entry()] });
    await runCatalogPhase({ store, ...fakeDeezer({ 3135556: track }), apply: true });
    expect(store.catalog[0].durationSeconds).toBe(229);
  });

  it('reads the track id from a Deezer link with a locale or query string', async () => {
    const store = fakeStore({ catalog: [entry({ streamingLinks: [{ label: 'Deezer', url: 'https://www.deezer.com/fr/track/3135556?utm=x' }] })] });
    const deezer = fakeDeezer({ 3135556: track });
    await runCatalogPhase({ store, ...deezer, apply: true });
    expect(deezer.calls).toEqual(['3135556']);
    expect(store.catalog[0].durationSeconds).toBe(229);
  });

  it('reads a Deezer link with a regional locale (fr-fr)', async () => {
    const store = fakeStore({ catalog: [entry({ streamingLinks: [{ label: 'Deezer', url: 'https://www.deezer.com/fr-fr/track/3135556' }] })] });
    await runCatalogPhase({ store, ...fakeDeezer({ 3135556: track }), apply: true });
    expect(store.catalog[0].durationSeconds).toBe(229);
  });

  it('a short Deezer link (link.deezer.com) is skipped with its own reason, to fill by hand', async () => {
    const store = fakeStore({ catalog: [entry({ streamingLinks: [{ label: 'Deezer', url: 'https://link.deezer.com/s/30abc' }] })] });
    const deezer = fakeDeezer({});
    const report = await runCatalogPhase({ store, ...deezer, apply: true });
    expect(deezer.calls).toEqual([]);
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'lien Deezer court (link.deezer.com) : à remplir à la main' });
  });

  it('skips an entry with no Deezer link, without calling Deezer', async () => {
    const store = fakeStore({ catalog: [entry({ streamingLinks: [{ label: 'YouTube', url: 'https://youtu.be/x' }] })] });
    const deezer = fakeDeezer({});
    const report = await runCatalogPhase({ store, ...deezer, apply: true });
    expect(deezer.calls).toEqual([]);
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'pas de lien Deezer' });
    expect(store.writes).toEqual([]);
  });

  it('skips a dead Deezer link and says what Deezer answered', async () => {
    const store = fakeStore({ catalog: [entry()] });
    const report = await runCatalogPhase({ store, ...fakeDeezer({}), apply: true });
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'lien Deezer mort (no data)' });
    expect(store.writes).toEqual([]);
  });

  it('skips a track without a usable duration', async () => {
    const store = fakeStore({ catalog: [entry()] });
    const report = await runCatalogPhase({ store, ...fakeDeezer({ 3135556: { ...track, duration: 0 } }), apply: true });
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'pas de durée sur Deezer' });
    expect(store.writes).toEqual([]);
  });

  it('a network error on one entry is reported and the batch goes on', async () => {
    const store = fakeStore({ catalog: [entry(), entry({ uid: 'c2', streamingLinks: deezerLinks('42') })] });
    const report = await runCatalogPhase({
      store, ...fakeDeezer({ 3135556: new Error('ECONNRESET'), 42: { ...track, id: 42, duration: 300 } }), apply: true,
    });
    expect(report.rows.map(r => r.status)).toEqual(['skipped', 'filled']);
    expect(report.rows[0].reason).toBe('erreur réseau (ECONNRESET)');
    expect(store.catalog[1].durationSeconds).toBe(300);
    expect(report).toMatchObject({ filled: 1, skipped: 1 });
  });

  it('a second run finds nothing left to do', async () => {
    const store = fakeStore({ catalog: [entry()] });
    await runCatalogPhase({ store, ...fakeDeezer({ 3135556: track }), apply: true });
    const again = await runCatalogPhase({ store, ...fakeDeezer({ 3135556: track }), apply: true });
    expect(again).toMatchObject({ rows: [], filled: 0, skipped: 0 });
  });
});

describe('phase catalog — the entry’s empty copies are filled with it, a banner only for a real difference', () => {
  const entry = { uid: 'c1', artist: 'Pixies', title: 'Where Is My Mind?', durationSeconds: null, version: 5, streamingLinks: deezerLinks('3135556') };
  const deezer = () => fakeDeezer({ 3135556: { id: 3135556, title: 'Where Is My Mind?', duration: 229, artist: { name: 'Pixies' } } });
  const copy = over => ({ uid: 's1', catalogUid: 'c1', durationSeconds: null, syncedAt: 5, sameOnceFilled: true, ...over });

  it('a copy up to date before and equal once filled moves with its entry: no banner', async () => {
    const store = fakeStore({ catalog: [{ ...entry }], songs: [copy()] });
    await runCatalogPhase({ store, ...deezer(), apply: true });
    expect(store.songs[0]).toMatchObject({ durationSeconds: 229, syncedAt: 6 });
    expect(store.catalog[0].version).toBe(6);
  });

  it('a copy already out of date keeps its stamp: its pending banner is not hidden', async () => {
    const store = fakeStore({ catalog: [{ ...entry }], songs: [copy({ syncedAt: 3 })] });
    const report = await runCatalogPhase({ store, ...deezer(), apply: true });
    expect(store.songs[0]).toMatchObject({ durationSeconds: 229, syncedAt: 3 });
    expect(report.rows[0]).toMatchObject({ copies: 1, banners: 1 });
  });

  it('a copy up to date that still differs (Keep mine) keeps its stamp: the banner shows the real difference', async () => {
    const store = fakeStore({ catalog: [{ ...entry }], songs: [copy({ sameOnceFilled: false })] });
    await runCatalogPhase({ store, ...deezer(), apply: true });
    expect(store.songs[0]).toMatchObject({ durationSeconds: 229, syncedAt: 5 });
  });

  it('never touches a copy with its own duration', async () => {
    const store = fakeStore({ catalog: [{ ...entry }], songs: [copy({ durationSeconds: 240 })] });
    const report = await runCatalogPhase({ store, ...deezer(), apply: true });
    expect(store.songs[0]).toMatchObject({ durationSeconds: 240, syncedAt: 5 });
    expect(report.rows[0]).toMatchObject({ copies: 0, banners: 0 });
  });

  it('dry-run counts the copies and banners and writes nothing', async () => {
    const store = fakeStore({ catalog: [{ ...entry }], songs: [copy(), copy({ uid: 's2', syncedAt: 3 })] });
    const report = await runCatalogPhase({ store, ...deezer(), apply: false });
    expect(report.rows[0]).toMatchObject({ copies: 2, banners: 1 });
    expect(report).toMatchObject({ copies: 2, banners: 1 });
    expect(store.writes).toEqual([]);
  });
});

const { runCopiesPhase } = require('../scripts/fill-durations');

describe('phase copies — an empty copy of an entry that already had a duration', () => {
  const entry = { uid: 'c1', durationSeconds: 229, version: 5 };
  const copy = over => ({ uid: 's1', artist: 'Pixies', title: 'Where Is My Mind?', catalogUid: 'c1', durationSeconds: null, syncedAt: 5, ...over });

  it('dry-run: lists what it would fill and writes nothing', async () => {
    const store = fakeStore({ catalog: [entry], songs: [copy()] });
    const report = await runCopiesPhase({ store, apply: false });
    expect(report.rows).toEqual([{ artist: 'Pixies', title: 'Where Is My Mind?', seconds: 229, status: 'filled' }]);
    expect(store.writes).toEqual([]);
  });

  it('--apply: fills the duration and leaves the stamp alone (the entry did not change)', async () => {
    const store = fakeStore({ catalog: [entry], songs: [copy({ syncedAt: 3 })] });
    await runCopiesPhase({ store, apply: true });
    expect(store.songs[0]).toMatchObject({ durationSeconds: 229, syncedAt: 3 });
  });

  it('never overwrites a duration the user typed, nor fills from an entry without one', async () => {
    const store = fakeStore({ catalog: [entry, { uid: 'c2', durationSeconds: null, version: 1 }], songs: [copy({ durationSeconds: 240 }), copy({ uid: 's2', catalogUid: 'c2' })] });
    const report = await runCopiesPhase({ store, apply: true });
    expect(report.rows).toEqual([]);
    expect(store.songs.map(s => s.durationSeconds)).toEqual([240, null]);
  });

  it('a second run finds nothing left to do', async () => {
    const store = fakeStore({ catalog: [entry], songs: [copy()] });
    await runCopiesPhase({ store, apply: true });
    expect(await runCopiesPhase({ store, apply: true })).toMatchObject({ rows: [], filled: 0 });
  });
});

const { runSessionsPhase } = require('../scripts/fill-durations');

describe('phase sessions — the minutes Mark as played would have written', () => {
  const song = { uid: 's1', artist: 'Pixies', title: 'Where Is My Mind?', durationSeconds: 229 }; // 3:49 → 4 min
  const entry = over => ({ uid: 'i1', songUid: 's1', minutes: null, ...over });
  const play = (n, item = 'i1') => Array.from({ length: n }, (_, k) => ({ uid: `p${item}${k}`, sessionItemUid: item }));

  it('dry-run: shows the minutes it would write and writes nothing', async () => {
    const store = fakeStore({ songs: [song], items: [entry()], plays: play(1) });
    const report = await runSessionsPhase({ store, apply: false });
    expect(report.rows).toEqual([{ artist: 'Pixies', title: 'Where Is My Mind?', plays: 1, minutes: 4, status: 'filled' }]);
    expect(store.writes).toEqual([]);
  });

  it('a song marked played twice in the session gets twice its minutes', async () => {
    const store = fakeStore({ songs: [song], items: [entry()], plays: play(2) });
    await runSessionsPhase({ store, apply: true });
    expect(store.items[0].minutes).toBe(8);
  });

  it('rounds each play like Mark as played: 2:20 played 3 times is 2 + 2 + 2', async () => {
    const store = fakeStore({ songs: [{ ...song, durationSeconds: 140 }], items: [entry()], plays: play(3) });
    await runSessionsPhase({ store, apply: true });
    expect(store.items[0].minutes).toBe(6);
  });

  it('leaves an entry added by hand on the Sessions page alone (its play comes from the journal)', async () => {
    const store = fakeStore({ songs: [song], items: [entry()], plays: [{ uid: 'j', sessionItemUid: 'i1', fromJournal: true }] });
    const report = await runSessionsPhase({ store, apply: true });
    expect(store.items[0].minutes).toBeNull();
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'ajoutée à la main' });
  });

  it('in doubt, leaves alone an entry added by hand and then marked played too', async () => {
    const store = fakeStore({ songs: [song], items: [entry()], plays: [...play(1), { uid: 'j', sessionItemUid: 'i1', fromJournal: true }] });
    const report = await runSessionsPhase({ store, apply: true });
    expect(store.items[0].minutes).toBeNull();
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'ajoutée à la main' });
  });

  it('leaves alone an entry with no play at all', async () => {
    const store = fakeStore({ songs: [song], items: [entry()], plays: [] });
    const report = await runSessionsPhase({ store, apply: true });
    expect(store.items[0].minutes).toBeNull();
    expect(report.rows[0]).toMatchObject({ status: 'skipped', reason: 'aucune écoute Mark as played' });
  });

  it('never overwrites minutes already there', async () => {
    const store = fakeStore({ songs: [song], items: [entry({ minutes: 10 })], plays: play(1) });
    const report = await runSessionsPhase({ store, apply: true });
    expect(store.items[0].minutes).toBe(10);
    expect(report.rows).toEqual([]);
  });

  it('skips a song still without a duration, or one under 30 s', async () => {
    const store = fakeStore({
      songs: [{ ...song, durationSeconds: null }, { ...song, uid: 's2', durationSeconds: 20 }],
      items: [entry(), entry({ uid: 'i2', songUid: 's2' })],
      plays: [...play(1), ...play(1, 'i2')],
    });
    const report = await runSessionsPhase({ store, apply: true });
    expect(report.rows.map(r => r.reason)).toEqual(['chanson sans durée', 'durée de moins de 30 s']);
    expect(store.writes).toEqual([]);
  });

  it('counts, and a second run finds nothing left to do', async () => {
    const store = fakeStore({ songs: [song], items: [entry(), entry({ uid: 'i2' })], plays: [...play(1), ...play(1, 'i2')] });
    expect(await runSessionsPhase({ store, apply: true })).toMatchObject({ filled: 2, skipped: 0 });
    expect(await runSessionsPhase({ store, apply: true })).toMatchObject({ rows: [], filled: 0 });
  });
});

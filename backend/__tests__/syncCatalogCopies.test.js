// #257 — the one-off catch-up: every existing Songlist copy receives what it lacks from its
// published Catalog entry (empty shared fields, official links), by the same rules as an entry
// write (utils/catalogCopySync). The database is an in-memory store with the real store's
// interface; the real store's queries are checked on a restored production copy (see the PR).
const { parseArgs, runCatchUp } = require('../scripts/sync-catalog-copies');
const { copySync } = require('../utils/catalogCopySync');

const official = (url) => ({ label: 'Spotify', url, source: 'catalog' });
const entry = (over = {}) => ({
  uid: 'c1', key: 'F#', bpm: 87, pitchStandard: 440, genre: ['Rock'], album: 'Doolittle',
  updatedAt: '2026-06-01T00:00:00.000Z',
  streamingLinks: [{ label: 'Spotify', url: 'https://open.spotify.com/track/1' }], ...over,
});
const copy = (over = {}) => ({
  uid: 's1', artist: 'Pixies', title: 'Hey', catalogUid: 'c1', key: 'F#', bpm: 87, pitchStandard: 440,
  genre: ['Rock'], album: 'Doolittle', streamingLinks: [official('https://open.spotify.com/track/1')],
  sourceCatalogSyncedAt: '2026-06-01T00:00:00.000Z', ...over,
});

function fakeStore({ entries = [], copies = [] } = {}) {
  const writes = [];
  return {
    writes, copies,
    async copiesWithEntries() {
      return copies.map(c => ({ copy: c, entry: entries.find(e => e.uid === c.catalogUid) })).filter(p => p.entry);
    },
    // Like the real store: re-reads the copy and its entry, recomputes, writes what's lacking.
    async applySync(copyUid) {
      const target = copies.find(c => c.uid === copyUid);
      const { updates } = copySync(target, entries.find(e => e.uid === target.catalogUid));
      if (!Object.keys(updates).length) return false;
      Object.assign(target, structuredClone(updates));
      writes.push([copyUid, updates]);
      return true;
    },
  };
}

describe('parseArgs', () => {
  it('dry-run by default', () => {
    expect(parseArgs([])).toEqual({ apply: false, allowRemote: false });
  });
  it('reads --apply and --allow-remote', () => {
    expect(parseArgs(['--apply', '--allow-remote'])).toEqual({ apply: true, allowRemote: true });
  });
  it('refuses an unknown argument', () => {
    expect(() => parseArgs(['--aply'])).toThrow(/Argument non reconnu : --aply/);
  });
});

describe('runCatchUp', () => {
  it('dry-run: reports what each copy would receive and writes nothing', async () => {
    const store = fakeStore({ entries: [entry()], copies: [copy({ bpm: null, streamingLinks: null })] });
    const report = await runCatchUp({ store, apply: false });
    expect(report.rows).toEqual([{ uid: 's1', artist: 'Pixies', title: 'Hey', fields: ['bpm'], links: true, status: 'filled' }]);
    expect(store.writes).toEqual([]);
  });

  it('--apply: the copy gets its empty fields and the official links, its own links kept', async () => {
    const mine = { label: 'Cover', url: 'https://youtu.be/me' };
    const store = fakeStore({ entries: [entry()], copies: [copy({ bpm: null, streamingLinks: [mine] })] });
    await runCatchUp({ store, apply: true });
    expect(store.copies[0]).toMatchObject({ bpm: 87, streamingLinks: [official('https://open.spotify.com/track/1'), mine] });
  });

  it('never overwrites a value the copy has', async () => {
    const store = fakeStore({ entries: [entry()], copies: [copy({ bpm: 120 })] });
    const report = await runCatchUp({ store, apply: true });
    expect(store.writes).toEqual([]);
    expect(report.rows).toEqual([]);
  });

  it('counts per field, copies whose links changed, and banners before / after', async () => {
    const store = fakeStore({
      entries: [entry({ updatedAt: '2026-09-01T00:00:00.000Z' })],
      copies: [
        copy({ uid: 'a', bpm: null, streamingLinks: null }),   // banner before, none after
        copy({ uid: 'b', album: null, key: null }),             // banner before, none after
        copy({ uid: 'c', bpm: 120 }),                           // real conflict: banner stays
        copy({ uid: 'd', sourceCatalogSyncedAt: '2026-09-01T00:00:00.000Z' }), // up to date: nothing
      ],
    });
    const report = await runCatchUp({ store, apply: true });
    expect(report).toMatchObject({
      copies: 4, filled: 2, skipped: 0,
      fields: { bpm: 1, album: 1, key: 1 }, links: 1,
      bannersBefore: 3, bannersAfter: 1,
    });
  });

  it('a write that fails is reported and the batch goes on', async () => {
    const store = fakeStore({ entries: [entry()], copies: [copy({ uid: 'a', bpm: null }), copy({ uid: 'b', key: null })] });
    const real = store.applySync;
    store.applySync = async (uid) => { if (uid === 'a') throw new Error('down'); return real(uid); };
    const report = await runCatchUp({ store, apply: true });
    expect(report.rows.map(r => [r.status, r.reason])).toEqual([['skipped', 'écriture refusée (down)'], ['filled', undefined]]);
    expect(store.copies[1].key).toBe('F#');
  });

  it('a second run finds nothing left to do', async () => {
    const store = fakeStore({ entries: [entry()], copies: [copy({ bpm: null, streamingLinks: null })] });
    await runCatchUp({ store, apply: true });
    expect(await runCatchUp({ store, apply: true })).toMatchObject({ rows: [], filled: 0 });
  });
});

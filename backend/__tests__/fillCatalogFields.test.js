// #259 / #261 — the apply step of the Catalog fill: it writes the reviewed proposals file. Only
// "fill" outcomes are written, only into fields still empty when the entry is re-read, and
// blank text ('') becomes empty. The database is an in-memory store with the real store's
// interface; the real store's queries are checked on a restored production copy (see the PR).
const { parseArgs, runApply } = require('../scripts/fill-catalog-fields');
const { entryUpdates } = require('../utils/catalogFill');

const full = {
  key: 'G', mode: 'Minor', bpm: 114, timeSignature: '4/4', durationSeconds: 340, language: ['English'],
  genre: ['Rock'], album: 'Machine Head', streamingLinks: [{ label: 'Deezer', url: 'https://www.deezer.com/track/1' }],
};
const entry = (over = {}) => ({ uid: 'c1', artist: 'Deep Purple', title: 'Smoke on the Water', ...full, ...over });
const fill = (value, source = 'deezer') => ({ outcome: 'fill', value, source });

function fakeStore(entries) {
  const writes = [];
  return {
    writes, entries,
    async publishedEntries() { return entries; },
    // Like the real store: re-reads the entry, keeps only what is still empty, writes it with its copies.
    async writeEntry(uid, fills, corrections) {
      const target = entries.find(e => e.uid === uid);
      const updates = entryUpdates(target, fills, corrections);
      if (!Object.keys(updates).length) return {};
      Object.assign(target, structuredClone(updates));
      writes.push([uid, updates]);
      return updates;
    },
  };
}

describe('parseArgs', () => {
  it('needs the proposals file; dry-run by default', () => {
    expect(parseArgs(['p.json'])).toEqual({ file: 'p.json', apply: false, allowRemote: false });
    expect(parseArgs(['--apply', 'p.json', '--allow-remote'])).toEqual({ file: 'p.json', apply: true, allowRemote: true });
  });
  it('refuses an unknown flag or a missing file', () => {
    expect(() => parseArgs(['--aply', 'p.json'])).toThrow(/Argument non reconnu : --aply/);
    expect(() => parseArgs(['--apply'])).toThrow(/fichier de propositions/);
  });
});

describe('runApply', () => {
  it('dry-run: reports what would be written and writes nothing', async () => {
    const store = fakeStore([entry({ album: null })]);
    const proposals = [{ uid: 'c1', fields: { album: fill('Machine Head') } }];
    const report = await runApply({ store, proposals, apply: false });
    expect(report.rows).toEqual([{ uid: 'c1', artist: 'Deep Purple', title: 'Smoke on the Water', fields: ['album'], status: 'filled' }]);
    expect(store.writes).toEqual([]);
  });

  it('--apply: writes the "fill" outcomes, never "review" nor "empty"', async () => {
    const store = fakeStore([entry({ album: null, genre: [], timeSignature: null })]);
    const proposals = [{ uid: 'c1', fields: {
      album: fill('Machine Head'),
      genre: { outcome: 'empty', reason: 'no Deezer genre maps to our list' },
      timeSignature: { outcome: 'review', candidates: [{ value: '4/4', source: 'songbpm' }] },
    } }];
    await runApply({ store, proposals, apply: true });
    expect(store.writes).toEqual([['c1', { album: 'Machine Head' }]]);
  });

  it('a field filled since the proposals were made is kept', async () => {
    const store = fakeStore([entry({ album: 'Made in Japan' })]);
    const report = await runApply({ store, proposals: [{ uid: 'c1', fields: { album: fill('Machine Head') } }], apply: true });
    expect(store.entries[0].album).toBe('Made in Japan');
    expect(report.rows).toEqual([]);
  });

  it('blank text becomes empty, on every entry, proposal or not', async () => {
    const store = fakeStore([entry({ uid: 'c2', key: '', timeSignature: '  ' })]);
    await runApply({ store, proposals: [], apply: true });
    expect(store.writes).toEqual([['c2', { key: null, timeSignature: null }]]);
  });

  it('a write that fails is reported and the batch goes on', async () => {
    const store = fakeStore([entry({ uid: 'a', album: null }), entry({ uid: 'b', album: null })]);
    const real = store.writeEntry;
    store.writeEntry = async (uid, fills) => { if (uid === 'a') throw new Error('down'); return real(uid, fills); };
    const proposals = ['a', 'b'].map(uid => ({ uid, fields: { album: fill('Machine Head') } }));
    const report = await runApply({ store, proposals, apply: true });
    expect(report.rows.map(r => [r.uid, r.status, r.reason])).toEqual([['a', 'skipped', 'écriture refusée (down)'], ['b', 'filled', undefined]]);
  });

  it('counts per field (filled, to review, left empty) and complete entries before / after', async () => {
    const store = fakeStore([
      entry({ uid: 'a', album: null }),
      entry({ uid: 'b', album: null, genre: [] }),
      entry({ uid: 'c' }),
    ]);
    const proposals = [
      { uid: 'a', fields: { album: fill('Machine Head') } },
      { uid: 'b', fields: { album: { outcome: 'review', candidates: [] }, genre: { outcome: 'empty', reason: 'x' } } },
    ];
    const report = await runApply({ store, proposals, apply: true });
    expect(report).toMatchObject({
      fields: { album: { filled: 1, review: 1, empty: 0 }, genre: { filled: 0, review: 0, empty: 1 } },
      completeBefore: 1, completeAfter: 2, filled: 1, skipped: 0,
    });
  });

  it('entries read as model instances (values behind get()) count right', async () => {
    const asInstance = (values) => ({ get: () => ({ ...values }) });
    const store = { publishedEntries: async () => [asInstance(entry({ uid: 'a' })), asInstance(entry({ uid: 'b', album: null }))] };
    const report = await runApply({ store, proposals: [{ uid: 'b', fields: { album: fill('Machine Head') } }], apply: false });
    expect(report).toMatchObject({ completeBefore: 1, completeAfter: 2, filled: 1 });
  });

  describe('named corrections (#265): the only values ever overwritten', () => {
    const gimme = (over = {}) => entry({ uid: 'g', artist: 'Spencer Davis', title: "Gimme Some Lovin'", durationSeconds: 73, ...over });
    const corrections = { durationSeconds: { from: 73, to: 177 }, artist: { from: 'Spencer Davis', to: 'The Spencer Davis Group' } };

    it('overwrites a set value while the entry still holds the approved "from"', async () => {
      const store = fakeStore([gimme()]);
      const report = await runApply({ store, proposals: [{ uid: 'g', fields: {}, corrections }], apply: true });
      expect(store.writes).toEqual([['g', { durationSeconds: 177, artist: 'The Spencer Davis Group' }]]);
      expect(report).toMatchObject({ corrected: 2 });
    });

    it('a value that changed since the approval is left alone', async () => {
      const store = fakeStore([gimme({ durationSeconds: 175 })]);
      await runApply({ store, proposals: [{ uid: 'g', fields: {}, corrections: { durationSeconds: { from: 73, to: 177 } } }], apply: true });
      expect(store.entries[0].durationSeconds).toBe(175);
    });

    it('a rename the database refuses (duplicate artist + title) is reported, the batch goes on', async () => {
      const store = fakeStore([gimme(), entry({ uid: 'b', album: null })]);
      const real = store.writeEntry;
      store.writeEntry = async (uid, fills, c) => {
        if (c?.artist) throw new Error('duplicate key value violates unique constraint');
        return real(uid, fills, c);
      };
      const proposals = [{ uid: 'g', fields: {}, corrections }, { uid: 'b', fields: { album: fill('Machine Head') } }];
      const report = await runApply({ store, proposals, apply: true });
      expect(report.rows.map(r => [r.uid, r.status])).toEqual([['g', 'skipped'], ['b', 'filled']]);
      expect(report.rows[0].reason).toMatch(/duplicate key/);
    });
  });

  it('a key is never written without its mode, nor a mode without its key', async () => {
    const store = fakeStore([
      entry({ uid: 'k', key: null, mode: null }),
      entry({ uid: 'm', key: null, mode: null }),
      entry({ uid: 'both', key: null, mode: null }),
      entry({ uid: 'has-mode', key: null, mode: 'Minor' }),
    ]);
    const report = await runApply({ store, apply: true, proposals: [
      { uid: 'k', fields: { key: fill('A') } },
      { uid: 'm', fields: { mode: fill('Minor') } },
      { uid: 'both', fields: { key: fill('A'), mode: fill('Minor') } },
      { uid: 'has-mode', fields: { key: fill('A') } },
    ] });
    expect(store.writes).toEqual([['both', { key: 'A', mode: 'Minor' }], ['has-mode', { key: 'A' }]]);
    expect(report.fields.key).toMatchObject({ filled: 2, refused: 1 });
    expect(report.fields.mode).toMatchObject({ filled: 1, refused: 1 });
  });

  it('a language outside the app’s list is refused at write time too', async () => {
    const store = fakeStore([entry({ uid: 'l', language: [] })]);
    const report = await runApply({ store, apply: true, languages: ['English', 'French'], proposals: [
      { uid: 'l', fields: { language: fill(['English', 'Klingon'], 'northwood') } },
    ] });
    expect(store.writes).toEqual([]);
    expect(report.fields.language).toMatchObject({ filled: 0, refused: 1 });
  });

  it('a fill whose field was set since the proposals is counted as kept', async () => {
    const store = fakeStore([entry({ album: 'Made in Japan' })]);
    const report = await runApply({ store, proposals: [{ uid: 'c1', fields: { album: fill('Machine Head') } }], apply: true });
    expect(report.fields.album).toMatchObject({ filled: 0, kept: 1 });
  });

  it('a second run finds nothing left to do', async () => {
    const store = fakeStore([entry({ album: null, key: '' })]);
    const proposals = [{ uid: 'c1', fields: { album: fill('Machine Head') } }];
    await runApply({ store, proposals, apply: true });
    expect(await runApply({ store, proposals, apply: true })).toMatchObject({ rows: [], filled: 0 });
  });
});

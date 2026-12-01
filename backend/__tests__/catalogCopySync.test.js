// #253 / #255 — the one place for the rules between a Songlist copy and its Catalog entry:
// what the copy receives without asking (empty shared fields, the entry's official links), and
// whether a real conflict remains (a shared field with a value on both sides that differs).
const { copySync } = require('../utils/catalogCopySync');

const entry = (values = {}) => ({
  key: 'F#', mode: 'Minor', bpm: 87, timeSignature: '4/4', durationSeconds: 258,
  language: ['English'], genre: ['Rock'], pitchStandard: 440, album: 'No Need to Argue',
  streamingLinks: [{ label: 'Spotify', url: 'https://open.spotify.com/track/1' }],
  ...values,
});
const official = (label, url) => ({ label, url, source: 'catalog' });
// A copy equal to its entry, official link included.
const copy = (values = {}) => ({
  ...entry(),
  streamingLinks: [official('Spotify', 'https://open.spotify.com/track/1')],
  ...values,
});

describe('copySync — what a copy receives', () => {
  it('a copy equal to its entry receives nothing and has no conflict', () => {
    expect(copySync(copy(), entry())).toEqual({ updates: {}, conflict: false });
  });

  it('every empty shared field gets the entry value', () => {
    const { updates } = copySync(
      copy({ key: null, mode: '', bpm: null, timeSignature: '  ', durationSeconds: null, album: null }),
      entry(),
    );
    expect(updates).toEqual({
      key: 'F#', mode: 'Minor', bpm: 87, timeSignature: '4/4', durationSeconds: 258, album: 'No Need to Argue',
    });
  });

  it('a field the copy has is never overwritten, even when it differs', () => {
    const { updates } = copySync(copy({ bpm: 120, album: 'Live' }), entry());
    expect(updates).toEqual({});
  });

  it('a list is filled only when empty, never merged', () => {
    expect(copySync(copy({ genre: [], language: null }), entry()).updates)
      .toEqual({ genre: ['Rock'], language: ['English'] });
    expect(copySync(copy({ genre: ['Grunge'] }), entry({ genre: ['Rock', 'Grunge'] })).updates).toEqual({});
  });

  it('a filled list is a copy, not the entry’s own array', () => {
    const e = entry();
    const { updates } = copySync(copy({ genre: null }), e);
    updates.genre.push('Pop');
    expect(e.genre).toEqual(['Rock']);
  });

  it('pitch standard is never filled: it always has a value, only compared (#255)', () => {
    expect(copySync(copy({ pitchStandard: null }), entry()).updates).toEqual({});
  });

  it('nothing to fill from an entry that has nothing either', () => {
    expect(copySync(copy({ key: null }), entry({ key: null })).updates).toEqual({});
  });
});

describe('copySync — the official links follow the entry', () => {
  it('a copy with none gets the entry’s, marked as the Catalog’s', () => {
    const { updates } = copySync(copy({ streamingLinks: null }), entry());
    expect(updates.streamingLinks).toEqual([official('Spotify', 'https://open.spotify.com/track/1')]);
  });

  it('the user’s own links stay, after the official ones', () => {
    const mine = { label: 'My cover', url: 'https://youtu.be/me' };
    const { updates } = copySync(copy({ streamingLinks: [mine] }), entry());
    expect(updates.streamingLinks).toEqual([official('Spotify', 'https://open.spotify.com/track/1'), mine]);
  });

  it('an official link replaced in the Catalog is replaced on the copy', () => {
    const { updates } = copySync(
      copy(),
      entry({ streamingLinks: [{ label: 'Spotify', url: 'https://open.spotify.com/track/2' }] }),
    );
    expect(updates.streamingLinks).toEqual([official('Spotify', 'https://open.spotify.com/track/2')]);
  });

  it('an official link removed from the Catalog is removed from the copy, the user’s kept', () => {
    const mine = { label: 'My cover', url: 'https://youtu.be/me' };
    const { updates } = copySync(copy({ streamingLinks: [official('Spotify', 'https://open.spotify.com/track/1'), mine] }), entry({ streamingLinks: null }));
    expect(updates.streamingLinks).toEqual([mine]);
  });

  it('links already the same, in another order: nothing to do', () => {
    const e = entry({ streamingLinks: [{ label: 'YouTube', url: 'https://youtu.be/a' }, { label: 'Spotify', url: 'https://open.spotify.com/track/1' }] });
    const c = copy({ streamingLinks: [official('Spotify', 'https://open.spotify.com/track/1'), official('YouTube', 'https://youtu.be/a')] });
    expect(copySync(c, e).updates).toEqual({});
  });
});

describe('copySync — a real conflict', () => {
  it('a shared field with a value on both sides that differs', () => {
    expect(copySync(copy({ bpm: 120 }), entry()).conflict).toBe(true);
  });

  it('a different album is a conflict', () => {
    expect(copySync(copy({ album: 'Live' }), entry()).conflict).toBe(true);
  });

  it('a different pitch standard is a conflict (440 is a value, not "empty")', () => {
    expect(copySync(copy({ pitchStandard: 440 }), entry({ pitchStandard: 432 })).conflict).toBe(true);
  });

  it('an empty side is not a conflict: it gets filled', () => {
    expect(copySync(copy({ bpm: null, genre: [] }), entry()).conflict).toBe(false);
    expect(copySync(copy(), entry({ bpm: null })).conflict).toBe(false);
  });

  it('missing official links are not a conflict', () => {
    expect(copySync(copy({ streamingLinks: null }), entry()).conflict).toBe(false);
  });

  it('lists compare as sets, text trimmed', () => {
    expect(copySync(copy({ genre: ['Metal', 'Rock'], key: ' F# ' }), entry({ genre: ['Rock', 'Metal'] })).conflict).toBe(false);
  });
});

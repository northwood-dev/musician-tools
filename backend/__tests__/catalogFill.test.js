// #259 / #261 — the decision rule of the Catalog fill: from a Catalog entry's current values and
// what the sources answered, each empty field gets one outcome — fill (value + source), review
// (candidates for northwood) or empty (reason). A field the entry already has is never proposed.
const { decideEntry } = require('../utils/catalogFill');

const entry = (over = {}) => ({
  uid: 'c1', artist: 'Deep Purple', title: 'Smoke on the Water',
  key: 'G', mode: 'Minor', bpm: 114, timeSignature: '4/4', album: 'Machine Head', genre: ['Rock'],
  ...over,
});

describe('time signature', () => {
  it('empty: taken from SongBPM', () => {
    const decision = decideEntry(entry({ timeSignature: null }), { songBpm: { timeSignature: '4/4' } });
    expect(decision.timeSignature).toEqual({ outcome: 'fill', value: '4/4', source: 'songbpm' });
  });

  it('stored as "" counts as empty', () => {
    expect(decideEntry(entry({ timeSignature: '' }), { songBpm: { timeSignature: '3/4' } }).timeSignature)
      .toEqual({ outcome: 'fill', value: '3/4', source: 'songbpm' });
  });

  it('SongBPM gives none (or no page): left empty', () => {
    expect(decideEntry(entry({ timeSignature: null }), { songBpm: null }).timeSignature)
      .toEqual({ outcome: 'empty', reason: 'SongBPM has none' });
  });

  it('already set: never proposed', () => {
    expect(decideEntry(entry({ timeSignature: '6/8' }), { songBpm: { timeSignature: '4/4' } })).toEqual({});
  });
});

describe('album: written alone only when Deezer and SongBPM / Genius agree', () => {
  const album = (deezer, songBpm) => decideEntry(entry({ album: null }), { deezer: { album: deezer }, songBpm: { album: songBpm } }).album;

  it('same album on both sides: filled', () => {
    expect(album('Off the Wall', 'Off the Wall')).toEqual({ outcome: 'fill', value: 'Off the Wall', source: 'deezer+songbpm' });
  });

  it.each([
    ['Machine Head (Remastered)', 'Machine Head', 'Machine Head'],
    ['Appetite For Destruction (Super Deluxe Edition)', 'Appetite for Destruction', 'Appetite For Destruction'],
    ["Whatever People Say I Am, That's What I'm Not", 'Whatever People Say I Am, That’s What I’m Not', "Whatever People Say I Am, That's What I'm Not"],
    ['Ghost Stories - Part 1', 'Ghost Stories – Part 1', 'Ghost Stories - Part 1'],
  ])('"%s" and "%s" agree (case, quotes, dashes, edition suffix): "%s"', (deezer, songBpm, expected) => {
    expect(album(deezer, songBpm)).toEqual({ outcome: 'fill', value: expected, source: 'deezer+songbpm' });
  });

  it('they disagree: to review, both candidates', () => {
    expect(album('Girls And Guitars', 'No Need to Argue')).toEqual({ outcome: 'review', candidates: [
      { value: 'Girls And Guitars', source: 'deezer' }, { value: 'No Need to Argue', source: 'songbpm' },
    ] });
  });

  it('only one source answers: to review', () => {
    expect(album('The Razors Edge', null)).toEqual({ outcome: 'review', candidates: [{ value: 'The Razors Edge', source: 'deezer' }] });
  });

  it('both agree on a compilation: to review, not written', () => {
    expect(album('Greatest Hits', 'Greatest Hits').outcome).toBe('review');
    expect(album('High Times: Singles 1992-2006', 'High Times: Singles 1992–2006').outcome).toBe('review');
  });

  it('a Deezer single is not an album: never a candidate', () => {
    const single = (songBpm) => decideEntry(entry({ album: null }), { deezer: { album: 'Actress', recordType: 'single' }, songBpm: { album: songBpm } }).album;
    expect(single(null)).toEqual({ outcome: 'empty', reason: 'no source has an album' });
    expect(single('The Long Way Round')).toEqual({ outcome: 'review', candidates: [{ value: 'The Long Way Round', source: 'songbpm' }] });
  });

  it('no answer at all: left empty', () => {
    expect(album(null, null)).toEqual({ outcome: 'empty', reason: 'no source has an album' });
  });

  it('already set: never proposed', () => {
    expect(decideEntry(entry(), { deezer: { album: 'Other' }, songBpm: { album: 'Other' } }).album).toBeUndefined();
  });
});

describe('genre', () => {
  it('empty: the Deezer album genres, mapped to our list, always to review (album-level, coarse)', () => {
    const decision = decideEntry(entry({ genre: [] }), { deezer: { genres: ['Rock', 'Soul & Funk'] } });
    expect(decision.genre).toEqual({ outcome: 'review', candidates: [{ value: ['Rock', 'R&B / Soul', 'Funk'], source: 'deezer' }] });
  });

  it.each([
    ['Electro', ['Electronic']], ['Rap/Hip Hop', ['Rap']], ['Films/Games', ['Soundtrack']],
    ['R&B', ['R&B / Soul']], ['Latin Music', ['Latin']], ['African Music', ['World']],
    ['Hard Rock', ['Hard Rock']], ['Disco', ['Disco']],
  ])('Deezer "%s" → %j', (deezerGenre, expected) => {
    expect(decideEntry(entry({ genre: null }), { deezer: { genres: [deezerGenre] } }).genre)
      .toEqual({ outcome: 'review', candidates: [{ value: expected, source: 'deezer' }] });
  });

  it('a genre with no mapping is dropped; nothing left means empty', () => {
    expect(decideEntry(entry({ genre: [] }), { deezer: { genres: ['Dance', 'Pop'] } }).genre)
      .toEqual({ outcome: 'review', candidates: [{ value: ['Pop'], source: 'deezer' }] });
    expect(decideEntry(entry({ genre: [] }), { deezer: { genres: ['Dance', 'Kids'] } }).genre)
      .toEqual({ outcome: 'empty', reason: 'no Deezer genre maps to our list' });
  });

  it('two Deezer genres mapping to the same one give it once', () => {
    expect(decideEntry(entry({ genre: [] }), { deezer: { genres: ['R&B', 'Soul & Funk'] } }).genre.candidates[0].value)
      .toEqual(['R&B / Soul', 'Funk']);
  });

  it('already set: never proposed', () => {
    expect(decideEntry(entry({ genre: ['Metal'] }), { deezer: { genres: ['Rock'] } }).genre).toBeUndefined();
  });
});

describe('BPM: SongBPM × Deezer (#262)', () => {
  const bpm = (songBpm, deezer) => decideEntry(entry({ bpm: null }), { songBpm: { bpm: songBpm }, deezer: { bpm: deezer } }).bpm;

  it('both agree (within 2 BPM): filled, rounded', () => {
    expect(bpm(124, 123.8)).toEqual({ outcome: 'fill', value: 124, source: 'songbpm+deezer' });
    expect(bpm(133, 133.4)).toEqual({ outcome: 'fill', value: 133, source: 'songbpm+deezer' });
  });

  it('one is double the other, only one in 60–180: that one', () => {
    expect(bpm(94, 190.5)).toEqual({ outcome: 'fill', value: 94, source: 'songbpm+deezer' });
    expect(bpm(55, 110)).toEqual({ outcome: 'fill', value: 110, source: 'songbpm+deezer' });
  });

  it('one is double the other, both plausible: to review, both candidates', () => {
    expect(bpm(77, 154)).toEqual({ outcome: 'review', candidates: [{ value: 77, source: 'songbpm' }, { value: 154, source: 'deezer' }] });
  });

  it('they disagree: to review', () => {
    expect(bpm(120, 96).outcome).toBe('review');
  });

  it('a single source (Deezer says 0 when it doesn’t know): to review with it', () => {
    expect(bpm(167, 0)).toEqual({ outcome: 'review', candidates: [{ value: 167, source: 'songbpm' }] });
    expect(bpm(null, 101.2)).toEqual({ outcome: 'review', candidates: [{ value: 101, source: 'deezer' }] });
  });

  it('no source: left empty', () => {
    expect(bpm(null, null)).toEqual({ outcome: 'empty', reason: 'no source has a BPM' });
  });

  it('already set: never proposed', () => {
    expect(decideEntry(entry({ bpm: 114 }), { songBpm: { bpm: 120 }, deezer: { bpm: 120 } }).bpm).toBeUndefined();
  });
});

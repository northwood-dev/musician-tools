const httpErrors = require('http-errors');

jest.mock('../models', () => {
  return {
    Song: {
      create: jest.fn(async (data) => ({ ...data, uid: 'test-uid' })),
      findOne: jest.fn(),
      findAll: jest.fn()
    },
    CatalogSong: {
      findByPk: jest.fn()
    },
    Instrument: {
      findOne: jest.fn()
    },
    SongPlay: {
      create: jest.fn(async (data) => ({ ...data, uid: 'play-uid' }))
    },
    PracticeSession: {
      findOne: jest.fn(async () => null),
      create: jest.fn(async (data) => ({ ...data, uid: 'session-uid', update: jest.fn() }))
    },
    SessionItem: {
      findOne: jest.fn(async () => null),
      create: jest.fn(async (data) => ({ ...data, uid: 'item-uid' })),
      count: jest.fn(async () => 0),
      sum: jest.fn(async () => 0)
    },
    sequelize: {
      // (options?, callback): a nested call (savepoint) reuses the same mock tx
    transaction: jest.fn(async (...args) => args[args.length - 1]({ id: 'tx' })),
      query: jest.fn(),
    }
  };
});

const { Song, SongPlay, PracticeSession, SessionItem, Instrument, CatalogSong, sequelize } = require('../models');
const { Op } = require('sequelize'); // real package (not mocked) — used to assert lookup WHERE clauses
const controller = require('../controllers/songcontroller');

// A played song the user owns, with a server-side title for the FR4 label snapshot
function ownedSong(overrides = {}) {
  return { uid: '55555555-5555-4555-8555-555555555555', userUid: 'user-1', title: 'Sweet Child', update: jest.fn(), ...overrides };
}

const TODAY = (() => {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
})();

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
}

function mockNext() {
  return jest.fn();
}

describe('songcontroller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('createSong persists timeSignature and mode', async () => {
    const req = {
      session: { user: 'user-1' },
      body: {
        title: 'Test Song',
        bpm: 120,
        key: 'C',
        timeSignature: '4/4',
        mode: 'Major'
      }
    };
    const res = mockRes();
    const next = mockNext();

    await controller.createSong(req, res, next);

    expect(Song.create).toHaveBeenCalled();
    const arg = Song.create.mock.calls[0][0];
    expect(arg.timeSignature).toBe('4/4');
    expect(arg.mode).toBe('Major');
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalled();
  });

  test('createSong persists durationSeconds (FR24)', async () => {
    const req = {
      session: { user: 'user-1' },
      body: { title: 'Test Song', durationSeconds: 210 }
    };
    await controller.createSong(req, mockRes(), mockNext());

    expect(Song.create.mock.calls[0][0].durationSeconds).toBe(210);
  });

  test('createSong defaults durationSeconds to null and clears out-of-range values', async () => {
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'No Duration' } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[0][0].durationSeconds).toBeNull();

    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Bad', durationSeconds: 'abc' } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[1][0].durationSeconds).toBeNull();
  });

  test('createSong normalizes bpm/pitchStandard (story 19.8): valid kept, invalid/out-of-range -> null (no 500)', async () => {
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Good', bpm: 120, pitchStandard: 432 } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[0][0].bpm).toBe(120);
    expect(Song.create.mock.calls[0][0].pitchStandard).toBe(432);

    // decimal, non-numeric, and beyond-bounds all fold to null instead of hitting the INTEGER column
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Bad bpm', bpm: 3.5 } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[1][0].bpm).toBeNull();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Huge bpm', bpm: 9999999999 } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[2][0].bpm).toBeNull();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Bad pitch', pitchStandard: 'x' } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[3][0].pitchStandard).toBeNull();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Wild pitch', pitchStandard: 900 } }, mockRes(), mockNext());
    expect(Song.create.mock.calls[4][0].pitchStandard).toBeNull();
  });

  test('createSong without a JSON body → 400, not 500 (story 7.5 req.body guard)', async () => {
    const next = mockNext();
    await controller.createSong({ session: { user: 'user-1' } }, mockRes(), next); // req.body undefined
    expect(next.mock.calls[0][0].status).toBe(400);
    expect(Song.create).not.toHaveBeenCalled();
  });

  test('updateSong updates timeSignature and mode', async () => {
    const update = jest.fn();
    Song.findOne.mockResolvedValue({
      userUid: 'user-1',
      update,
    });

    const req = {
      params: { uid: '55555555-5555-4555-8555-555555555555' },
      session: { user: 'user-1' },
      body: {
        timeSignature: '3/4',
        mode: 'Minor'
      }
    };
    const res = mockRes();
    const next = mockNext();

    await controller.updateSong(req, res, next);

    expect(update).toHaveBeenCalled();
    const arg = update.mock.calls[0][0];
    expect(arg.timeSignature).toBe('3/4');
    expect(arg.mode).toBe('Minor');
    expect(res.json).toHaveBeenCalled();
  });

  test('updateSong updates durationSeconds; an absent field leaves it untouched (FR24)', async () => {
    const update = jest.fn();
    Song.findOne.mockResolvedValue({ userUid: 'user-1', durationSeconds: 420, update });

    await controller.updateSong(
      { params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' }, body: { durationSeconds: 720 } },
      mockRes(),
      mockNext()
    );
    expect(update.mock.calls[0][0].durationSeconds).toBe(720);

    // Field absent from the payload → keep the song's current value
    const update2 = jest.fn();
    Song.findOne.mockResolvedValue({ userUid: 'user-1', durationSeconds: 420, update: update2 });
    await controller.updateSong(
      { params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' }, body: { title: 'Renamed' } },
      mockRes(),
      mockNext()
    );
    expect(update2.mock.calls[0][0].durationSeconds).toBe(420);
  });

  // #306: "no tuning set" IS standard tuning, so the server never stores an explicit standard.
  describe('#306 — one way to store standard tuning', () => {
    const SONG_UID = '55555555-5555-4555-8555-555555555555';

    test('createSong stores an explicit standard and an Other tuning as no tuning, keeps the rest', async () => {
      await controller.createSong(
        { session: { user: 'user-1' }, body: { title: 'Tuned', instrumentTuning: { Guitar: 'EADGBE', Bass: 'DADG', Other: 'Other' } } },
        mockRes(),
        mockNext()
      );
      expect(Song.create.mock.calls[0][0].instrumentTuning).toEqual({ Bass: 'DADG' });
    });

    test('updateSong stores an explicit standard as no tuning; an absent field keeps the song\'s tuning', async () => {
      const update = jest.fn();
      Song.findOne.mockResolvedValue({ userUid: 'user-1', instrumentTuning: { Guitar: 'DADGBE' }, update });
      await controller.updateSong(
        { params: { uid: SONG_UID }, session: { user: 'user-1' }, body: { instrumentTuning: { Guitar: 'EADGBE', Ukulele: 'DGBE', Other: 'Other' } } },
        mockRes(),
        mockNext()
      );
      expect(update.mock.calls[0][0].instrumentTuning).toEqual({ Ukulele: 'DGBE' });

      const update2 = jest.fn();
      Song.findOne.mockResolvedValue({ userUid: 'user-1', instrumentTuning: { Guitar: 'DADGBE' }, update: update2 });
      await controller.updateSong(
        { params: { uid: SONG_UID }, session: { user: 'user-1' }, body: { title: 'Renamed' } },
        mockRes(),
        mockNext()
      );
      expect(update2.mock.calls[0][0].instrumentTuning).toEqual({ Guitar: 'DADGBE' });
    });
  });

  // #211: a song typed by hand is suggested to the Catalog unless its owner unchecks the box.
  describe('#211 — suggestion to the Catalog', () => {
    const UID = '55555555-5555-4555-8555-555555555555';
    const create = (body) => controller.createSong({ session: { user: 'user-1' }, body: { title: 'Wonderwall', ...body } }, mockRes(), mockNext());
    async function updateFrom(current, body, extra = {}) {
      const update = jest.fn();
      Song.findOne.mockResolvedValue({ userUid: 'user-1', title: 'Wonderwall', catalogSuggestion: current, update, ...extra });
      await controller.updateSong({ params: { uid: UID }, session: { user: 'user-1' }, body }, mockRes(), mockNext());
      return update.mock.calls[0][0].catalogSuggestion;
    }

    test('createSong: suggested only when the form asks for it, private otherwise', async () => {
      await create({ catalogSuggestion: 'suggested' });
      expect(Song.create.mock.calls.at(-1)[0].catalogSuggestion).toBe('suggested');
      await create({ catalogSuggestion: 'private' });
      expect(Song.create.mock.calls.at(-1)[0].catalogSuggestion).toBe('private');
      await create({});
      expect(Song.create.mock.calls.at(-1)[0].catalogSuggestion).toBe('private');
    });

    test('createSong: a client cannot create a song as rejected (or any other value)', async () => {
      await create({ catalogSuggestion: 'rejected' });
      expect(Song.create.mock.calls.at(-1)[0].catalogSuggestion).toBe('private');
      await create({ catalogSuggestion: 'public' });
      expect(Song.create.mock.calls.at(-1)[0].catalogSuggestion).toBe('private');
    });

    test('updateSong: the checkbox toggles private ↔ suggested; absent keeps the state', async () => {
      expect(await updateFrom('private', { catalogSuggestion: 'suggested' })).toBe('suggested');
      expect(await updateFrom('suggested', { catalogSuggestion: 'private' })).toBe('private');
      expect(await updateFrom('suggested', { title: 'Renamed' })).toBe('suggested');
    });

    test('updateSong: an edit of a rejected song (the form resends its state as is) keeps it rejected', async () => {
      expect(await updateFrom('rejected', { catalogSuggestion: 'rejected', bpm: 87 })).toBe('rejected');
      expect(await updateFrom('rejected', { bpm: 87 })).toBe('rejected');
    });

    test('updateSong: a quick uncheck + check of a rejected song (only `suggested` reaches the server) suggests it again', async () => {
      expect(await updateFrom('rejected', { catalogSuggestion: 'suggested' })).toBe('suggested');
    });

    test('updateSong: a song linked to the Catalog keeps its state, whatever is sent', async () => {
      expect(await updateFrom('suggested', { catalogSuggestion: 'private' }, { sourceCatalogUid: 'cat-1' })).toBe('suggested');
      expect(await updateFrom('private', { catalogSuggestion: 'suggested' }, { sourceCatalogUid: 'cat-1' })).toBe('private');
    });

    test('updateSong: unchecking a rejected song makes it private, so checking again re-suggests it', async () => {
      expect(await updateFrom('rejected', { catalogSuggestion: 'private' })).toBe('private');
      expect(await updateFrom('private', { catalogSuggestion: 'suggested' })).toBe('suggested');
    });

    test('updateSong: a client cannot reject its own song (only a curator can)', async () => {
      expect(await updateFrom('suggested', { catalogSuggestion: 'rejected' })).toBe('suggested');
    });
  });

  describe('16.1 — trim title/artist/album (dedup)', () => {
    test('createSong trims title, artist and album', async () => {
      await controller.createSong(
        { session: { user: 'user-1' }, body: { title: '  Thriller  ', artist: '  michael jackson  ', album: '  Thriller  ' } },
        mockRes(),
        mockNext()
      );
      const arg = Song.create.mock.calls[0][0];
      expect(arg.title).toBe('Thriller');
      expect(arg.artist).toBe('michael jackson');
      expect(arg.album).toBe('Thriller');
    });

    test('createSong collapses whitespace-only artist/album to null', async () => {
      await controller.createSong(
        { session: { user: 'user-1' }, body: { title: 'Solo', artist: '   ', album: '' } },
        mockRes(),
        mockNext()
      );
      const arg = Song.create.mock.calls[0][0];
      expect(arg.artist).toBeNull();
      expect(arg.album).toBeNull();
    });

    test('createSong with a whitespace-only title → 400, not persisted', async () => {
      const next = mockNext();
      await controller.createSong({ session: { user: 'user-1' }, body: { title: '   ' } }, mockRes(), next);
      expect(next.mock.calls[0][0].status).toBe(400);
      expect(Song.create).not.toHaveBeenCalled();
    });

    test('updateSong trims artist; an absent field leaves it untouched; a whitespace title keeps the existing one', async () => {
      const update = jest.fn();
      Song.findOne.mockResolvedValue({ userUid: 'user-1', title: 'Old Title', artist: 'old artist', update });
      await controller.updateSong(
        { params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' }, body: { artist: '  bowie  ', title: '   ' } },
        mockRes(),
        mockNext()
      );
      const arg = update.mock.calls[0][0];
      expect(arg.artist).toBe('bowie');      // trimmed
      expect(arg.title).toBe('Old Title');   // whitespace-only title → keep existing (no 400, no blank)

      const update2 = jest.fn();
      Song.findOne.mockResolvedValue({ userUid: 'user-1', artist: 'kept artist', update: update2 });
      await controller.updateSong(
        { params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' }, body: { title: 'Renamed' } },
        mockRes(),
        mockNext()
      );
      expect(update2.mock.calls[0][0].artist).toBe('kept artist'); // artist absent → untouched
    });

    test('updateSong trims album and title', async () => {
      const update = jest.fn();
      Song.findOne.mockResolvedValue({ userUid: 'user-1', update });
      await controller.updateSong(
        { params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' }, body: { title: '  Real Title  ', album: '  Off the Wall  ' } },
        mockRes(),
        mockNext()
      );
      const arg = update.mock.calls[0][0];
      expect(arg.title).toBe('Real Title');
      expect(arg.album).toBe('Off the Wall');
    });

    test('createSong does not coerce a non-string title (0 → 400, not "0")', async () => {
      const next = mockNext();
      await controller.createSong({ session: { user: 'user-1' }, body: { title: 0 } }, mockRes(), next);
      expect(next.mock.calls[0][0].status).toBe(400);
      expect(Song.create).not.toHaveBeenCalled();
    });
  });

  describe('17.1 — duplicate (title, artist) → typed 409', () => {
    const SONG_UID = '55555555-5555-4555-8555-555555555555';
    function uniqueError() {
      return Object.assign(new Error('duplicate key value violates unique constraint'), {
        name: 'SequelizeUniqueConstraintError',
      });
    }

    test('createSong maps a unique-constraint violation to 409 with the existing song', async () => {
      const existing = { uid: 'existing-uid', userUid: 'user-1', title: 'Yesterday', artist: 'The Beatles' };
      Song.create.mockRejectedValueOnce(uniqueError());
      Song.findOne.mockResolvedValueOnce(existing); // best-effort lookup for the 409 body
      const res = mockRes();
      const next = mockNext();

      await controller.createSong(
        { session: { user: 'user-1' }, body: { title: 'Yesterday', artist: 'The Beatles' } },
        res,
        next,
      );

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        error: 'duplicate_song',
        message: 'A song with this title and artist already exists',
        song: existing,
      });
      expect(next).not.toHaveBeenCalled(); // not routed to the 500 handler

      // Prove the lookup is scoped to the user, folds title+artist, and (on create)
      // excludes NO row — 3 AND clauses: { userUid }, lower(title), COALESCE(lower(artist),'').
      const lookup = Song.findOne.mock.calls[0][0].where[Op.and];
      expect(lookup).toEqual(expect.arrayContaining([{ userUid: 'user-1' }]));
      expect(lookup.some((c) => c && c.uid)).toBe(false); // no Op.ne exclusion on create
      expect(lookup).toHaveLength(3); // userUid + folded title + folded artist
    });

    test('createSong 409 still returns (song: null) when the lookup fails', async () => {
      Song.create.mockRejectedValueOnce(uniqueError());
      Song.findOne.mockRejectedValueOnce(new Error('lookup boom'));
      const res = mockRes();
      const next = mockNext();

      await controller.createSong(
        { session: { user: 'user-1' }, body: { title: 'Yesterday' } },
        res,
        next,
      );

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'duplicate_song', song: null }));
      expect(next).not.toHaveBeenCalled();
    });

    test('updateSong maps a unique-constraint violation to 409, excluding the edited row', async () => {
      const existing = { uid: 'other-uid', userUid: 'user-1', title: 'Yesterday', artist: 'The Beatles' };
      const update = jest.fn().mockRejectedValueOnce(uniqueError());
      Song.findOne
        .mockResolvedValueOnce({ uid: SONG_UID, userUid: 'user-1', title: 'Old', artist: 'old', update }) // fetch
        .mockResolvedValueOnce(existing); // helper lookup
      const res = mockRes();
      const next = mockNext();

      await controller.updateSong(
        { params: { uid: SONG_UID }, session: { user: 'user-1' }, body: { title: 'Yesterday', artist: 'The Beatles' } },
        res,
        next,
      );

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        error: 'duplicate_song',
        message: 'A song with this title and artist already exists',
        song: existing,
      });
      expect(next).not.toHaveBeenCalled();

      // Prove the lookup (2nd findOne — after the row fetch) scopes to the user AND
      // excludes the edited row via Op.ne — 4 AND clauses incl. { uid: { [Op.ne] } }.
      const lookup = Song.findOne.mock.calls[1][0].where[Op.and];
      expect(lookup).toEqual(expect.arrayContaining([{ userUid: 'user-1' }]));
      const uidClause = lookup.find((c) => c && c.uid);
      expect(uidClause).toBeDefined();
      expect(uidClause.uid[Op.ne]).toBe(SONG_UID); // edited row is excluded
      expect(lookup).toHaveLength(4); // userUid + folded title + folded artist + uid exclusion
    });

    test('a non-unique error is still a 500 (createSong)', async () => {
      Song.create.mockRejectedValueOnce(new Error('some other db error'));
      const res = mockRes();
      const next = mockNext();

      await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Whatever' } }, res, next);

      expect(res.status).not.toHaveBeenCalledWith(409);
      expect(next.mock.calls[0][0].status).toBe(500);
    });
  });

  describe('markSongPlayed (4.1 — feeds the journal)', () => {
    function markReq(body) {
      return { params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' }, body };
    }

    test('AC1: with no session that day creates the day session and adds the song as a no-minutes entry', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      PracticeSession.findOne.mockResolvedValue(null);

      const res = mockRes();
      const next = mockNext();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, next);

      expect(PracticeSession.create).toHaveBeenCalledTimes(1);
      const sessionArg = PracticeSession.create.mock.calls[0][0];
      // Epic 8: the session no longer carries a durationMinutes column.
      expect(sessionArg).toMatchObject({ userUid: 'user-1', date: TODAY, instrumentType: 'Guitar' });
      expect(sessionArg).not.toHaveProperty('durationMinutes');

      expect(SessionItem.create).toHaveBeenCalledTimes(1);
      const itemArg = SessionItem.create.mock.calls[0][0];
      // FR4: label is the server-side snapshot of the song title; no minutes (FR21)
      expect(itemArg).toMatchObject({ sessionUid: 'session-uid', songUid: '55555555-5555-4555-8555-555555555555', label: 'Sweet Child', minutes: null });

      // 4.2: the play is LINKED to the created entry (cascade target)
      const playArg = SongPlay.create.mock.calls[0][0];
      expect(playArg.sessionItemUid).toBe('item-uid');

      expect(res.status).toHaveBeenCalledWith(201);
      expect(next).not.toHaveBeenCalled();
    });

    test('AC2: reuses an existing same-instrument session that day instead of creating a new one', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      PracticeSession.findOne.mockResolvedValue({ uid: 'existing-session', instrumentType: 'Guitar', durationMinutes: null, update: jest.fn() });
      SessionItem.count.mockResolvedValue(2);

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());

      expect(PracticeSession.create).not.toHaveBeenCalled();
      expect(SessionItem.create).toHaveBeenCalledTimes(1);
      const itemArg = SessionItem.create.mock.calls[0][0];
      expect(itemArg.sessionUid).toBe('existing-session');
      expect(itemArg.position).toBe(2); // appended after the existing entries
    });

    test('AC3: a bass session exists but not guitar — a distinct guitar session is created (one per instrument)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      // findOne is scoped to the instrument, so the guitar lookup returns null
      PracticeSession.findOne.mockResolvedValue(null);

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());

      expect(PracticeSession.findOne).toHaveBeenCalledTimes(1);
      const where = PracticeSession.findOne.mock.calls[0][0].where;
      expect(where).toMatchObject({ userUid: 'user-1', date: TODAY, instrumentType: 'Guitar' });
      expect(PracticeSession.create).toHaveBeenCalledTimes(1);
    });

    test('AC4: re-marking a song already in the day session adds no duplicate entry', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      PracticeSession.findOne.mockResolvedValue({ uid: 'existing-session', instrumentType: 'Guitar', durationMinutes: null, update: jest.fn() });
      SessionItem.findOne.mockResolvedValue({ uid: 'already-there', songUid: '55555555-5555-4555-8555-555555555555' });

      const res = mockRes();
      const next = mockNext();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, next);

      expect(SessionItem.create).not.toHaveBeenCalled();
      // 4.2: the play links to the EXISTING entry, not a new one
      expect(SongPlay.create.mock.calls[0][0].sessionItemUid).toBe('already-there');
      expect(res.status).toHaveBeenCalledWith(201); // still a success, just idempotent
      expect(next).not.toHaveBeenCalled();
    });

    test('6.1 AC2 (pre-fill): a song duration (seconds) pre-fills the new entry minutes, rounded (FR21 amended)', async () => {
      Song.findOne.mockResolvedValue(ownedSong({ durationSeconds: 240 })); // 4:00
      PracticeSession.findOne.mockResolvedValue(null);
      SessionItem.findOne.mockResolvedValue(null); // no existing entry → a new one is created

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());

      expect(SessionItem.create).toHaveBeenCalledTimes(1);
      expect(SessionItem.create.mock.calls[0][0].minutes).toBe(4);
      expect(res.status).toHaveBeenCalledWith(201);
    });

    // Epic 8 (story 8.3): the markSongPlayed → session.durationMinutes sync of
    // 6.1 is removed — the session total now derives from the entries' minutes
    // (heatmap sums SessionItem.minutes), so marking a song only creates/accrues
    // the entry and never updates a session total. The entry-minute behaviours
    // (pre-fill, rounding, accrual) below are unchanged.

    test('6.1 AC2 (rounding): a 3:30 song (210s) rounds to 4 minutes on the entry', async () => {
      Song.findOne.mockResolvedValue(ownedSong({ durationSeconds: 210 })); // 3:30 → round(3.5) = 4
      PracticeSession.findOne.mockResolvedValue(null);
      SessionItem.findOne.mockResolvedValue(null);

      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), mockNext());

      expect(SessionItem.create.mock.calls[0][0].minutes).toBe(4);
    });

    test('6.1 AC3 (no duration): a song without a duration keeps the no-minutes entry (FR21 original)', async () => {
      Song.findOne.mockResolvedValue(ownedSong()); // no durationSeconds
      PracticeSession.findOne.mockResolvedValue(null);
      SessionItem.findOne.mockResolvedValue(null);

      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), mockNext());

      expect(SessionItem.create.mock.calls[0][0].minutes).toBeNull();
    });

    test('6.1 AC3 (sub-30s rounds to nothing): a 20s song adds a no-minutes entry', async () => {
      Song.findOne.mockResolvedValue(ownedSong({ durationSeconds: 20 })); // round(0.33) = 0 → null
      PracticeSession.findOne.mockResolvedValue(null);
      SessionItem.findOne.mockResolvedValue(null);

      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), mockNext());

      expect(SessionItem.create.mock.calls[0][0].minutes).toBeNull();
    });

    test('6.1 AC4 (cumul): re-marking a song with a duration increments the existing entry minutes, no duplicate', async () => {
      Song.findOne.mockResolvedValue(ownedSong({ durationSeconds: 240 })); // 4:00 → 4 min
      PracticeSession.findOne.mockResolvedValue({ uid: 'existing-session', instrumentType: 'Guitar', durationMinutes: null, update: jest.fn() });
      const existingItem = { uid: 'already-there', songUid: '55555555-5555-4555-8555-555555555555', minutes: 10, update: jest.fn() };
      SessionItem.findOne.mockResolvedValue(existingItem);

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());

      expect(SessionItem.create).not.toHaveBeenCalled(); // no duplicate entry (AC4)
      expect(existingItem.update).toHaveBeenCalledTimes(1);
      expect(existingItem.update.mock.calls[0][0]).toMatchObject({ minutes: 14 }); // 10 + 4 accrued
      // The play still links to the same (now incremented) entry
      expect(SongPlay.create.mock.calls[0][0].sessionItemUid).toBe('already-there');
      expect(res.status).toHaveBeenCalledWith(201);
    });

    test('6.1 AC4 (cumul from no minutes): an existing no-minutes entry accrues the duration from zero', async () => {
      Song.findOne.mockResolvedValue(ownedSong({ durationSeconds: 300 })); // 5:00 → 5 min
      PracticeSession.findOne.mockResolvedValue({ uid: 'existing-session', instrumentType: 'Guitar', durationMinutes: null, update: jest.fn() });
      const existingItem = { uid: 'already-there', songUid: '55555555-5555-4555-8555-555555555555', minutes: null, update: jest.fn() };
      SessionItem.findOne.mockResolvedValue(existingItem);

      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), mockNext());

      expect(existingItem.update.mock.calls[0][0]).toMatchObject({ minutes: 5 });
    });

    // #250: the answer says when the song has no duration and its session entry has no minutes,
    // so the page can say why the session shows 0 for it.
    describe('noDuration in the answer (#250)', () => {
      const answer = res => res.json.mock.calls[0][0];

      test('a song without a duration, its new session entry without minutes: noDuration', async () => {
        Song.findOne.mockResolvedValue(ownedSong());
        PracticeSession.findOne.mockResolvedValue(null);
        SessionItem.findOne.mockResolvedValue(null);
        const res = mockRes();
        await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());
        expect(res.status).toHaveBeenCalledWith(201);
        expect(answer(res)).toMatchObject({ sessionItemUid: 'item-uid', noDuration: true });
      });

      test('a song with a duration: no flag', async () => {
        Song.findOne.mockResolvedValue(ownedSong({ durationSeconds: 210 }));
        PracticeSession.findOne.mockResolvedValue(null);
        SessionItem.findOne.mockResolvedValue(null);
        const res = mockRes();
        await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());
        expect(answer(res).noDuration).toBe(false);
      });

      test('no instrument, so no session entry: no flag', async () => {
        Song.findOne.mockResolvedValue(ownedSong());
        const res = mockRes();
        await controller.markSongPlayed(markReq({ playedOn: TODAY }), res, mockNext());
        expect(answer(res).noDuration).toBe(false);
      });

      test('an entry that already has minutes (typed by the user): no flag, it does have minutes', async () => {
        Song.findOne.mockResolvedValue(ownedSong());
        PracticeSession.findOne.mockResolvedValue({ uid: 'existing-session', instrumentType: 'Guitar', update: jest.fn() });
        SessionItem.findOne.mockResolvedValue({ uid: 'already-there', minutes: 8, update: jest.fn() });
        const res = mockRes();
        await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, mockNext());
        expect(answer(res).noDuration).toBe(false);
      });
    });

    test('6.1 AC4 (no duration): re-marking a song without a duration leaves the existing entry untouched', async () => {
      Song.findOne.mockResolvedValue(ownedSong()); // no durationSeconds
      PracticeSession.findOne.mockResolvedValue({ uid: 'existing-session', instrumentType: 'Guitar', durationMinutes: null, update: jest.fn() });
      const existingItem = { uid: 'already-there', songUid: '55555555-5555-4555-8555-555555555555', minutes: 8, update: jest.fn() };
      SessionItem.findOne.mockResolvedValue(existingItem);

      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), mockNext());

      expect(existingItem.update).not.toHaveBeenCalled(); // no accrual without a duration
      expect(SessionItem.create).not.toHaveBeenCalled();
    });

    test('AC5 (timestamp): the SongPlay is stamped on the client day (UTC day == playedOn), not the server day', async () => {
      Song.findOne.mockResolvedValue(ownedSong());

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: '2026-03-10' }), res, mockNext());

      expect(SongPlay.create).toHaveBeenCalledTimes(1);
      const playArg = SongPlay.create.mock.calls[0][0];
      // The UTC calendar day is the client day — that is what the heatmap derives
      expect(playArg.playedAt.toISOString().slice(0, 10)).toBe('2026-03-10');
    });

    test('two marks the same day get distinct, orderable playedAt values (last-played sort)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());

      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: '2026-03-10' }), mockRes(), mockNext());
      // Advance a tick so the time-of-day differs
      await new Promise(resolve => setTimeout(resolve, 5));
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: '2026-03-10' }), mockRes(), mockNext());

      const first = SongPlay.create.mock.calls[0][0].playedAt.getTime();
      const second = SongPlay.create.mock.calls[1][0].playedAt.getTime();
      expect(second).toBeGreaterThan(first); // distinct → orderable
    });

    test('AC5 (validation): a missing, malformed, future or pre-1900 playedOn is rejected with 400', async () => {
      Song.findOne.mockResolvedValue(ownedSong());

      for (const playedOn of [undefined, '', 'garbage', '2026-02-31', '0205-06-07', '2999-01-01']) {
        const next = mockNext();
        await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn }), mockRes(), next);
        expect(next.mock.calls[0][0].status).toBe(400);
      }
      expect(SongPlay.create).not.toHaveBeenCalled();
      expect(PracticeSession.create).not.toHaveBeenCalled();
    });

    test('AC6: the SongPlay record is always created (per-instrument history preserved)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      Instrument.findOne.mockResolvedValue({ uid: 'inst-1', userUid: 'user-1' }); // owned (story 7.5)

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', instrumentUid: 'inst-1', playedOn: TODAY }), res, mockNext());

      expect(SongPlay.create).toHaveBeenCalledTimes(1);
      const playArg = SongPlay.create.mock.calls[0][0];
      expect(playArg).toMatchObject({ songUid: '55555555-5555-4555-8555-555555555555', instrumentUid: 'inst-1', instrumentType: 'Guitar' });
    });

    test('without an instrument the play is recorded but no session is created (FR7 needs an instrument)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());

      const res = mockRes();
      await controller.markSongPlayed(markReq({ playedOn: TODAY }), res, mockNext());

      expect(SongPlay.create).toHaveBeenCalledTimes(1);
      // A standalone play (no journal entry) is not linked to anything (4.2)
      expect(SongPlay.create.mock.calls[0][0].sessionItemUid).toBeNull();
      expect(PracticeSession.findOne).not.toHaveBeenCalled();
      expect(PracticeSession.create).not.toHaveBeenCalled();
      expect(SessionItem.create).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(201);
    });

    test('an out-of-range instrument records the play but skips the session (play stays durable)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      const longInstrument = 'x'.repeat(256);

      const res = mockRes();
      const next = mockNext();
      await controller.markSongPlayed(markReq({ instrumentType: longInstrument, playedOn: TODAY }), res, next);

      // The play is recorded (not lost to a rollback) with a null instrument...
      expect(SongPlay.create).toHaveBeenCalledTimes(1);
      expect(SongPlay.create.mock.calls[0][0].instrumentType).toBeNull();
      // ...and no session is created from an invalid instrument
      expect(PracticeSession.findOne).not.toHaveBeenCalled();
      expect(PracticeSession.create).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(201);
      expect(next).not.toHaveBeenCalled();
    });

    test('a NUL byte in the instrument is treated as invalid — play kept, session skipped', async () => {
      Song.findOne.mockResolvedValue(ownedSong());

      const res = mockRes();
      await controller.markSongPlayed(markReq({ instrumentType: `Gui${String.fromCharCode(0)}tar`, playedOn: TODAY }), res, mockNext());

      expect(SongPlay.create).toHaveBeenCalledTimes(1);
      expect(PracticeSession.create).not.toHaveBeenCalled();
    });

    test('a failure inside the transaction rolls back and maps to 500', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      PracticeSession.findOne.mockResolvedValue(null); // reach the create step
      // The session step throws inside the transaction
      PracticeSession.create.mockRejectedValueOnce(new Error('insert failed'));

      const res = mockRes();
      const next = mockNext();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), res, next);

      expect(next.mock.calls[0][0].status).toBe(500);
      expect(res.status).not.toHaveBeenCalledWith(201);
    });

    test('rejects unauthenticated (401), unknown song (404) and another user\'s song (404, story 7.5)', async () => {
      const anon = mockNext();
      await controller.markSongPlayed({ params: { uid: '55555555-5555-4555-8555-555555555555' }, session: {}, body: { playedOn: TODAY } }, mockRes(), anon);
      expect(anon.mock.calls[0][0].status).toBe(401);

      Song.findOne.mockResolvedValue(null);
      const missing = mockNext();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), missing);
      expect(missing.mock.calls[0][0].status).toBe(404);

      // Story 7.5: another user's song is scoped out → indistinguishable 404 (no 403 oracle).
      Song.findOne.mockResolvedValue(null);
      const forbidden = mockNext();
      await controller.markSongPlayed(markReq({ instrumentType: 'Guitar', playedOn: TODAY }), mockRes(), forbidden);
      expect(forbidden.mock.calls[0][0].status).toBe(404);

      expect(SongPlay.create).not.toHaveBeenCalled();
    });

    test('a foreign/unknown instrumentUid is rejected with 404 (story 7.5)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      Instrument.findOne.mockResolvedValue(null); // not owned by the user
      const next = mockNext();
      await controller.markSongPlayed(
        markReq({ instrumentUid: 'foreign-instr', instrumentType: 'Guitar', playedOn: TODAY }),
        mockRes(),
        next
      );
      expect(next.mock.calls[0][0].status).toBe(404);
      expect(SongPlay.create).not.toHaveBeenCalled();
    });

    test('an owned instrumentUid is accepted (story 7.5)', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      Instrument.findOne.mockResolvedValue({ uid: 'instr-1', userUid: 'user-1' });
      PracticeSession.findOne.mockResolvedValue(null);
      const res = mockRes();
      await controller.markSongPlayed(
        markReq({ instrumentUid: 'instr-1', instrumentType: 'Guitar', playedOn: TODAY }),
        res,
        mockNext()
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });
  });

  describe('getSong (story 7.5 — scoped, no IDOR)', () => {
    test('returns the song when owned', async () => {
      Song.findOne.mockResolvedValue(ownedSong());
      const res = mockRes();
      await controller.getSong({ params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' } }, res, mockNext());
      expect(res.json).toHaveBeenCalled();
    });

    test('401 when unauthenticated', async () => {
      const next = mockNext();
      await controller.getSong({ params: { uid: '55555555-5555-4555-8555-555555555555' }, session: {} }, mockRes(), next);
      expect(next.mock.calls[0][0].status).toBe(401);
    });

    test('another user\'s song → 404 (scoped out, no existence oracle)', async () => {
      Song.findOne.mockResolvedValue(null); // scoped where excludes it
      const next = mockNext();
      await controller.getSong({ params: { uid: '55555555-5555-4555-8555-555555555555' }, session: { user: 'user-1' } }, mockRes(), next);
      expect(next.mock.calls[0][0].status).toBe(404);
    });
  });
});
describe('deleteSong (Story 5.6: cleans playlists)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function deleteReq() {
    return { session: { user: 'user-1' }, params: { uid: '55555555-5555-4555-8555-555555555555' } };
  }

  test('destroys the song; playlist cleanup is handled by the FK cascade (Story 5.7, no manual strip)', async () => {
    const song = ownedSong({ destroy: jest.fn() });
    Song.findOne.mockResolvedValue(song);

    const res = mockRes();
    await controller.deleteSong(deleteReq(), res, mockNext());

    expect(song.destroy).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ message: 'Song deleted successfully' });
  });

  test('401 when not authenticated', async () => {
    const next = mockNext();
    await controller.deleteSong({ session: {}, params: { uid: '55555555-5555-4555-8555-555555555555' } }, mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(401);
  });

  test('404 when the song does not exist', async () => {
    Song.findOne.mockResolvedValue(null);
    const next = mockNext();
    await controller.deleteSong(deleteReq(), mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(404);
  });

  test('404 for another user — scoped out, no destroy (story 7.5)', async () => {
    // The scoped findOne excludes a foreign song → null → 404 (no 403 oracle).
    Song.findOne.mockResolvedValue(null);
    const next = mockNext();
    await controller.deleteSong(deleteReq(), mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(404);
  });
});

describe('malformed uid guard (404, not a 500)', () => {
  beforeEach(() => jest.clearAllMocks());
  test.each([
    ['getSong', (c, req) => c.getSong(req, mockRes(), req._next)],
    ['updateSong', (c, req) => c.updateSong(req, mockRes(), req._next)],
    ['deleteSong', (c, req) => c.deleteSong(req, mockRes(), req._next)],
  ])('%s with a non-UUID uid → 404 without touching the DB', async (_label, call) => {
    const next = mockNext();
    const req = { session: { user: 'user-1' }, params: { uid: 'not-a-uuid' }, body: {}, _next: next };
    await call(controller, req);
    expect(Song.findOne).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0].status).toBe(404);
  });
});

// ---- Story 21.1: Catalog provenance + drift + refresh ----

const CATALOG_UID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SONG_UID = '55555555-5555-4555-8555-555555555555';

function catalogCopy(overrides = {}) {
  const base = {
    uid: SONG_UID, userUid: 'user-1', title: 'Zombie', artist: 'The Cranberries', capo: 3,
    sourceCatalogUid: CATALOG_UID, sourceCatalogSyncedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  };
  return { ...base, toJSON: () => ({ ...base }), update: jest.fn(async (u) => ({ ...base, ...u })) };
}
function publishedCatalog(overrides = {}) {
  return {
    uid: CATALOG_UID, publishedAt: '2026-01-01', updatedAt: '2026-06-01T00:00:00.000Z',
    key: 'F#', bpm: 90, mode: 'Major', timeSignature: '4/4', durationSeconds: 200, pitchStandard: 432,
    language: ['English'], genre: ['Rock'], streamingLinks: [{ label: 'Spotify', url: 'https://x' }], ...overrides,
  };
}

describe('getSong — Catalog provenance/drift (story 21.1)', () => {
  beforeEach(() => jest.clearAllMocks());

  // #255: the banner needs a real conflict — a shared field with a value on both sides that
  // differs — on top of the entry having changed since the copy's stamp.
  test('published source + newer updatedAt + a real conflict → sourceCatalog.drift true', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ bpm: 120 }));
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ updatedAt: '2026-06-01T00:00:00.000Z' }));
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    const body = res.json.mock.calls[0][0];
    expect(body.sourceCatalog).toEqual({ uid: CATALOG_UID, updatedAt: '2026-06-01T00:00:00.000Z', drift: true });
  });

  test('newer entry, but the copy only lacks values and official links → drift false (#255)', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ key: null, bpm: null, streamingLinks: null }));
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ updatedAt: '2026-06-01T00:00:00.000Z' }));
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.json.mock.calls[0][0].sourceCatalog.drift).toBe(false);
  });

  test('never stamped, no real conflict → drift false (#255)', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ sourceCatalogSyncedAt: null }));
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog());
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.json.mock.calls[0][0].sourceCatalog.drift).toBe(false);
  });

  test('a real conflict kept with Keep mine (stamp at the entry version) → drift false until the entry changes', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ bpm: 120, sourceCatalogSyncedAt: '2026-06-01T00:00:00.000Z' }));
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ updatedAt: '2026-06-01T00:00:00.000Z' }));
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.json.mock.calls[0][0].sourceCatalog.drift).toBe(false);
  });

  test('published source not newer → drift false', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ sourceCatalogSyncedAt: '2026-06-01T00:00:00.000Z' }));
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ updatedAt: '2026-06-01T00:00:00.000Z' }));
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.json.mock.calls[0][0].sourceCatalog.drift).toBe(false);
  });

  test('draft source → no sourceCatalog field (no draft leak)', async () => {
    Song.findOne.mockResolvedValue(catalogCopy());
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ publishedAt: null }));
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.json.mock.calls[0][0].sourceCatalog).toBeUndefined();
  });

  test('no sourceCatalogUid → response unchanged, no Catalog lookup', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ sourceCatalogUid: null }));
    const res = mockRes();
    await controller.getSong({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(CatalogSong.findByPk).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].sourceCatalog).toBeUndefined();
  });
});

describe('refreshSongFromCatalog (story 21.1)', () => {
  beforeEach(() => jest.clearAllMocks());

  test('overwrites intrinsic, preserves personal/identity, stamps syncedAt', async () => {
    const song = catalogCopy();
    Song.findOne.mockResolvedValue(song);
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog());
    const res = mockRes();
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());

    const payload = song.update.mock.calls[0][0];
    expect(payload.key).toBe('F#');
    expect(payload.bpm).toBe(90);
    expect(payload.pitchStandard).toBe(432);
    expect(payload.language).toEqual(['English']);
    expect(payload.sourceCatalogSyncedAt).toBe('2026-06-01T00:00:00.000Z');
    // personal + identity NOT in the payload
    expect(payload).not.toHaveProperty('capo');
    expect(payload).not.toHaveProperty('notes');
    expect(payload).not.toHaveProperty('title');
    expect(payload).not.toHaveProperty('artist');
    expect(res.json).toHaveBeenCalled();
  });

  test('takes the album too: it belongs to the reference recording (#254)', async () => {
    const song = catalogCopy({ album: 'Old album' });
    Song.findOne.mockResolvedValue(song);
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ album: 'No Need to Argue' }));
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, mockRes(), mockNext());
    expect(song.update.mock.calls[0][0].album).toBe('No Need to Argue');
  });

  test('deep-clones the JSON fields (no shared reference with the Catalog entry)', async () => {
    const song = catalogCopy();
    Song.findOne.mockResolvedValue(song);
    const catalog = publishedCatalog();
    CatalogSong.findByPk.mockResolvedValue(catalog);
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, mockRes(), mockNext());
    const payload = song.update.mock.calls[0][0];
    expect(payload.genre).toEqual(['Rock']);
    expect(payload.genre).not.toBe(catalog.genre); // cloned, not the same array
  });

  test('404 when the song is not the user\'s / unknown', async () => {
    Song.findOne.mockResolvedValue(null);
    const next = mockNext();
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(404);
  });

  test('409 not_from_catalog when the song has no sourceCatalogUid', async () => {
    Song.findOne.mockResolvedValue(catalogCopy({ sourceCatalogUid: null }));
    const res = mockRes();
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].error).toBe('not_from_catalog');
  });

  test('409 source_unavailable when the source is gone (findByPk null)', async () => {
    Song.findOne.mockResolvedValue(catalogCopy());
    CatalogSong.findByPk.mockResolvedValue(null);
    const res = mockRes();
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].error).toBe('source_unavailable');
  });

  test('409 source_unavailable when the source is a DRAFT (publishedAt null) — no refresh', async () => {
    const song = catalogCopy();
    Song.findOne.mockResolvedValue(song);
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ publishedAt: null }));
    const res = mockRes();
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, mockNext());
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].error).toBe('source_unavailable');
    expect(song.update).not.toHaveBeenCalled(); // copy left untouched
  });
});

// #235: "Keep mine" — the owner keeps their values; the song is stamped with the entry's current
// version, so the "different values" banner goes until the entry changes again.
describe('keepSongValues (#235)', () => {
  beforeEach(() => jest.clearAllMocks());
  const call = async () => {
    const res = mockRes();
    const next = mockNext();
    await controller.keepSongValues({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, res, next);
    return { res, next };
  };

  test('stamps the song with the entry version and changes nothing else', async () => {
    const song = catalogCopy();
    Song.findOne.mockResolvedValue(song);
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog());
    const { res, next } = await call();
    expect(next).not.toHaveBeenCalled();
    expect(song.update).toHaveBeenCalledWith({ sourceCatalogSyncedAt: '2026-06-01T00:00:00.000Z' });
    expect(res.json).toHaveBeenCalled();
  });

  test("404 when the song is someone else's or unknown, or the uid is malformed", async () => {
    Song.findOne.mockResolvedValue(null);
    const { next } = await call();
    expect(next.mock.calls[0][0].status).toBe(404);
    const bad = mockNext();
    await controller.keepSongValues({ session: { user: 'user-1' }, params: { uid: 'nope' } }, mockRes(), bad);
    expect(bad.mock.calls[0][0].status).toBe(404);
  });

  test('401 without a session', async () => {
    const next = mockNext();
    await controller.keepSongValues({ session: {}, params: { uid: SONG_UID } }, mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(401);
  });

  test('409 not_from_catalog when the song has no Catalog source', async () => {
    const song = catalogCopy({ sourceCatalogUid: null });
    Song.findOne.mockResolvedValue(song);
    const { res } = await call();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].error).toBe('not_from_catalog');
    expect(song.update).not.toHaveBeenCalled();
  });

  test.each([
    ['gone', null],
    ['a draft', { publishedAt: null }],
  ])('409 source_unavailable when the entry is %s', async (_name, entry) => {
    const song = catalogCopy();
    Song.findOne.mockResolvedValue(song);
    CatalogSong.findByPk.mockResolvedValue(entry && publishedCatalog(entry));
    const { res } = await call();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].error).toBe('source_unavailable');
    expect(song.update).not.toHaveBeenCalled();
  });

});

describe('addInstrumentToSongs (#71: one instrument on several songs)', () => {
  const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  // A song row the user owns: update() changes it in place, as Sequelize does.
  const row = (uid, instrument) => {
    const song = { uid, userUid: 'user-1', instrument };
    song.update = jest.fn(async (changes) => Object.assign(song, changes));
    song.toJSON = () => ({ uid: song.uid, instrument: song.instrument });
    return song;
  };
  const call = (body) => {
    const res = mockRes();
    const next = mockNext();
    return controller.addInstrumentToSongs({ session: { user: 'user-1' }, body }, res, next).then(() => ({ res, next }));
  };

  test('adds the instrument to songs lacking it, keeps their others, and counts the songs that had it', async () => {
    const guitarOnly = row(A, ['Guitar']);
    const hasBass = row(B, ['Bass']);
    Song.findAll.mockResolvedValue([guitarOnly, hasBass]);

    const { res, next } = await call({ songUids: [A, B], instrument: 'Bass' });

    expect(next).not.toHaveBeenCalled();
    expect(guitarOnly.update).toHaveBeenCalledWith({ instrument: ['Guitar', 'Bass'] }, expect.anything());
    expect(hasBass.update).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      added: 1,
      alreadyHad: 1,
      songs: [{ uid: A, instrument: ['Guitar', 'Bass'] }, { uid: B, instrument: ['Bass'] }],
    });
  });

  test("a song not found among the user's (someone else's, or gone) refuses the whole request, nothing changed", async () => {
    const mine = row(A, []);
    Song.findAll.mockResolvedValue([mine]); // B is filtered out by the user scope

    const { res, next } = await call({ songUids: [A, B], instrument: 'Bass' });

    expect(next.mock.calls[0][0].status).toBe(404);
    expect(mine.update).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(Song.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userUid: 'user-1' }),
    }));
  });

  test('a malformed song uid is a 404 before any query, not a 500', async () => {
    Song.findAll.mockClear();

    const { next } = await call({ songUids: [A, 'not-a-uuid'], instrument: 'Bass' });

    expect(next.mock.calls[0][0].status).toBe(404);
    expect(Song.findAll).not.toHaveBeenCalled();
  });

  test('a song with no instrument (imported before #34) gets one, inside one transaction with the rows locked', async () => {
    const imported = row(A, null);
    Song.findAll.mockResolvedValue([imported]);
    sequelize.transaction.mockClear();

    const { res } = await call({ songUids: [A], instrument: 'Bass' });

    expect(imported.update).toHaveBeenCalledWith({ instrument: ['Bass'] }, { transaction: { id: 'tx' } });
    expect(sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(Song.findAll).toHaveBeenCalledWith(expect.objectContaining({ transaction: { id: 'tx' }, lock: true }));
    expect(res.json).toHaveBeenCalledWith({ added: 1, alreadyHad: 0, songs: [{ uid: A, instrument: ['Bass'] }] });
  });

  test.each([
    ['missing', undefined],
    ['not a list', A],
    ['empty', []],
  ])('a song list %s is a 400, nothing queried or written', async (_case, songUids) => {
    Song.findAll.mockClear();
    sequelize.transaction.mockClear();

    const { res, next } = await call({ songUids, instrument: 'Bass' });

    expect(next.mock.calls[0][0].status).toBe(400);
    expect(Song.findAll).not.toHaveBeenCalled();
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test.each([
    ['missing', undefined],
    ['not a text', 42],
    ['blank', '   '],
  ])('an instrument %s is a 400, nothing queried or written', async (_case, instrument) => {
    Song.findAll.mockClear();
    sequelize.transaction.mockClear();

    const { res, next } = await call({ songUids: [A], instrument });

    expect(next.mock.calls[0][0].status).toBe(400);
    expect(Song.findAll).not.toHaveBeenCalled();
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('the instrument is stored without surrounding spaces, so " Bass" on a song with Bass is no duplicate', async () => {
    const hasBass = row(A, ['Bass']);
    const none = row(B, null);
    Song.findAll.mockResolvedValue([hasBass, none]);

    const { res } = await call({ songUids: [A, B], instrument: ' Bass ' });

    expect(hasBass.update).not.toHaveBeenCalled();
    expect(none.update).toHaveBeenCalledWith({ instrument: ['Bass'] }, expect.anything());
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ added: 1, alreadyHad: 1 }));
  });

  test('the same song listed twice is counted once, not refused', async () => {
    const song = row(A, []);
    Song.findAll.mockResolvedValue([song]);

    const { res, next } = await call({ songUids: [A, A], instrument: 'Bass' });

    expect(next).not.toHaveBeenCalled();
    expect(song.update).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ added: 1, alreadyHad: 0 }));
  });

  test('an instrument stored as a single text (older format) is kept and extended', async () => {
    const older = row(A, 'Guitar');
    Song.findAll.mockResolvedValue([older]);

    await call({ songUids: [A], instrument: 'Bass' });

    expect(older.update).toHaveBeenCalledWith({ instrument: ['Guitar', 'Bass'] }, expect.anything());
  });
});

describe('Songlist streaming links (#108)', () => {
  beforeEach(() => jest.clearAllMocks());

  const create = async (streamingLinks) => {
    const res = mockRes();
    const next = mockNext();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Creep', streamingLinks } }, res, next);
    return { res, next };
  };

  test('a javascript: link is refused with 400 and nothing is stored', async () => {
    const { next } = await create([{ url: 'javascript:alert(1)', label: 'x' }]);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(Song.create).not.toHaveBeenCalled();
  });

  test('an update with a data: link is refused with 400 and the song is untouched', async () => {
    const song = ownedSong();
    Song.findOne.mockResolvedValue(song);
    const next = mockNext();
    await controller.updateSong(
      { session: { user: 'user-1' }, params: { uid: song.uid }, body: { streamingLinks: [{ url: 'data:text/html,hi' }] } },
      mockRes(), next,
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(song.update).not.toHaveBeenCalled();
  });

  const link = (over = {}) => ({ url: 'https://www.youtube.com/watch?v=XFkzRNyygfk', ...over });
  test.each([
    ['not a list', { url: 'https://a.example' }],
    ['a link that is not an object', ['https://a.example']],
    ['a URL that is not text', [{ url: 42 }]],
    ['a URL over 2048 characters', [link({ url: `https://a.example/${'x'.repeat(2032)}` })]],
    ['a label over 100 characters', [link({ label: 'x'.repeat(101) })]],
    ['a label that is not text', [link({ label: 7 })]],
    ['an unknown source', [link({ source: 'user' })]],
    ['11 links of your own', Array.from({ length: 11 }, (_, i) => link({ url: `https://a.example/${i}` }))],
  ])('%s is refused with 400', async (_name, streamingLinks) => {
    const { next } = await create(streamingLinks);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(Song.create).not.toHaveBeenCalled();
  });

  test('valid links at the limits are stored as given', async () => {
    const links = [
      link({ url: `https://a.example/${'x'.repeat(2030)}`, label: 'x'.repeat(100) }),
      link({ label: 'Lesson', source: 'catalog' }),
      ...Array.from({ length: 8 }, (_, i) => link({ url: `http://a.example/${i}` })),
    ];
    expect(links[0].url).toHaveLength(2048);
    const { next } = await create(links);
    expect(next).not.toHaveBeenCalled();
    expect(Song.create).toHaveBeenCalledWith(expect.objectContaining({ streamingLinks: links }));
  });
});

describe('Catalog links in a Songlist copy (#110)', () => {
  beforeEach(() => jest.clearAllMocks());

  const SP_OLD = { label: 'Spotify', url: 'https://open.spotify.com/track/old', source: 'catalog' };
  const LESSON = { label: 'Lesson', url: 'https://www.youtube.com/watch?v=lesson' };
  const MINE = { url: 'https://radiohead.bandcamp.com/track/creep' };

  const refresh = async (copyLinks, catalogLinks) => {
    const song = catalogCopy({ streamingLinks: copyLinks });
    Song.findOne.mockResolvedValue(song);
    CatalogSong.findByPk.mockResolvedValue(publishedCatalog({ streamingLinks: catalogLinks }));
    await controller.refreshSongFromCatalog({ session: { user: 'user-1' }, params: { uid: SONG_UID } }, mockRes(), mockNext());
    return song.update.mock.calls[0][0].streamingLinks;
  };

  test('refresh replaces the Catalog links and keeps the personal ones after them', async () => {
    const links = await refresh(
      [LESSON, SP_OLD, MINE],
      [{ label: 'YouTube', url: 'https://youtu.be/new' }, { label: 'Spotify', url: 'https://open.spotify.com/track/new' }],
    );
    expect(links).toEqual([
      { label: 'YouTube', url: 'https://youtu.be/new', source: 'catalog' },
      { label: 'Spotify', url: 'https://open.spotify.com/track/new', source: 'catalog' },
      LESSON,
      MINE,
    ]);
  });

  test('a Catalog entry without links leaves only the personal ones', async () => {
    expect(await refresh([SP_OLD, MINE], null)).toEqual([MINE]);
  });

  test('a copy without links gets the Catalog ones, marked', async () => {
    expect(await refresh(null, [{ label: 'Deezer', url: 'https://www.deezer.com/track/1' }]))
      .toEqual([{ label: 'Deezer', url: 'https://www.deezer.com/track/1', source: 'catalog' }]);
  });

  test('no links on either side stays empty', async () => {
    expect(await refresh(null, null)).toBeNull();
  });
});

describe('the 10-link cap counts personal links only (#35 review)', () => {
  beforeEach(() => jest.clearAllMocks());
  const personal = (n) => Array.from({ length: n }, (_, i) => ({ url: `https://a.example/${i}` }));
  const marked = [
    { label: 'YouTube', url: 'https://youtu.be/a', source: 'catalog' },
    { label: 'Spotify', url: 'https://open.spotify.com/track/b', source: 'catalog' },
    { label: 'Deezer', url: 'https://www.deezer.com/track/1', source: 'catalog' },
  ];

  test('10 personal links plus 3 Catalog links are accepted (what a refresh can produce)', async () => {
    const next = mockNext();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Creep', streamingLinks: [...marked, ...personal(10)] } }, mockRes(), next);
    expect(next).not.toHaveBeenCalled();
  });

  test('a 4th Catalog-marked link is refused', async () => {
    const next = mockNext();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Creep', streamingLinks: [...marked, { ...marked[0], url: 'https://youtu.be/z' }] } }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
  });
});

describe('instrument links are checked (#113)', () => {
  beforeEach(() => jest.clearAllMocks());

  const create = async (instrumentLinks) => {
    const next = mockNext();
    await controller.createSong({ session: { user: 'user-1' }, body: { title: 'Creep', instrumentLinks } }, mockRes(), next);
    return next;
  };
  const lesson = (over = {}) => ({ url: 'https://youtu.be/lesson', label: 'Lesson', ...over });

  const INVALID = [
    ['a javascript: link', { Guitar: [lesson({ url: 'javascript:alert(1)' })] }],
    ['an URL over 2048 characters', { Guitar: [lesson({ url: `https://a.example/${'x'.repeat(2031)}` })] }],
    ['a label over 100 characters', { Guitar: [lesson({ label: 'x'.repeat(101) })] }],
    ['a label that is not text', { Guitar: [lesson({ label: 3 })] }],
    ['an 11th link on one instrument', { Guitar: Array.from({ length: 11 }, (_, i) => lesson({ url: `https://a.example/${i}` })) }],
    ['a field that is not an object', [lesson()]],
    ['an instrument whose value is not a list', { Guitar: lesson() }],
    ['an instrument name over 50 characters', { ['G'.repeat(51)]: [lesson()] }],
    ['a link with a source (instrument links never come from the Catalog)', { Guitar: [lesson({ source: 'catalog' })] }],
  ];

  test.each(INVALID)('%s is refused with 400 and nothing is stored', async (_name, instrumentLinks) => {
    const next = await create(instrumentLinks);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(Song.create).not.toHaveBeenCalled();
  });

  test('10 links on each of two instruments, at the length limits, are stored as given', async () => {
    const ten = (p) => Array.from({ length: 10 }, (_, i) => ({ url: `https://a.example/${p}${i}` }));
    const instrumentLinks = {
      Guitar: [lesson({ url: `https://a.example/${'x'.repeat(2030)}`, label: 'x'.repeat(100) }), ...ten('g').slice(1)],
      ['B'.repeat(50)]: ten('b'),
    };
    const next = await create(instrumentLinks);
    expect(next).not.toHaveBeenCalled();
    expect(Song.create).toHaveBeenCalledWith(expect.objectContaining({ instrumentLinks }));
  });

  test.each(INVALID)('on update, %s is refused with 400 and the song is untouched', async (_name, instrumentLinks) => {
    const song = ownedSong();
    Song.findOne.mockResolvedValue(song);
    const next = mockNext();
    await controller.updateSong({ session: { user: 'user-1' }, params: { uid: song.uid }, body: { instrumentLinks } }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    expect(song.update).not.toHaveBeenCalled();
  });
});

// #244: the Songlist's plays in ONE request — each song's latest play per instrument (the list
// only shows and sorts by the last play), grouped by song. A song's page keeps its own request
// for the whole history.
describe('getLastPlays (#244)', () => {
  const call = async (session = { user: 'user-1' }) => {
    const res = mockRes();
    const next = mockNext();
    await controller.getLastPlays({ session }, res, next);
    return { res, next };
  };
  beforeEach(() => { sequelize.query.mockReset(); });

  test('needs a session (401), without reading anything', async () => {
    const { next } = await call({});
    expect(next.mock.calls[0][0].status).toBe(401);
    expect(sequelize.query).not.toHaveBeenCalled();
  });

  test("reads only the user's own songs", async () => {
    sequelize.query.mockResolvedValue([]);
    await call();
    expect(sequelize.query.mock.calls[0][1].replacements).toEqual({ userUid: 'user-1' });
  });

  test('groups the plays by song, most recent first; a song never played is absent', async () => {
    sequelize.query.mockResolvedValue([
      { uid: 'p2', songUid: 's1', instrumentType: 'Guitar', instrumentUid: null, playedAt: '2026-03-02T10:00:00.000Z' },
      { uid: 'p1', songUid: 's1', instrumentType: 'Bass', instrumentUid: 'i9', playedAt: '2026-03-01T10:00:00.000Z' },
      { uid: 'p3', songUid: 's2', instrumentType: null, instrumentUid: null, playedAt: '2026-02-01T10:00:00.000Z' },
    ]);
    const { res } = await call();
    expect(res.json).toHaveBeenCalledWith({
      s1: [
        { uid: 'p2', songUid: 's1', instrumentType: 'Guitar', instrumentUid: null, playedAt: '2026-03-02T10:00:00.000Z' },
        { uid: 'p1', songUid: 's1', instrumentType: 'Bass', instrumentUid: 'i9', playedAt: '2026-03-01T10:00:00.000Z' },
      ],
      s2: [{ uid: 'p3', songUid: 's2', instrumentType: null, instrumentUid: null, playedAt: '2026-02-01T10:00:00.000Z' }],
    });
  });

  test('a database failure is a 500', async () => {
    sequelize.query.mockRejectedValue(new Error('down'));
    const { next } = await call();
    expect(next.mock.calls[0][0].status).toBe(500);
  });
});

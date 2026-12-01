const { Song, SongPlay, PracticeSession, SessionItem, Instrument, CatalogSong, sequelize } = require('../models');
const { Op, fn, col, where: whereFn } = require('sequelize');
const createError = require('http-errors');
const { songlistLinksError, refreshedLinks, instrumentLinksError } = require('../utils/streamingLinks');
const logger = require('../logger');
const { fetchSongMetadata } = require('../services/songMetadataService');
// Shared FR19 day-validation helpers (same definition as the session controller)
const { DATE_PATTERN, MIN_DATE, isValidCalendarDate, maxAllowedDate } = require('../utils/sessionDates');
const { isUuid } = require('../utils/uuid');
const { sameTitle, sameArtist } = require('../utils/songIdentity');
const { sumMinutes, playMinutes } = require('../utils/sessionMerge');
const { copySync } = require('../utils/catalogCopySync');
const { COMPARED_FIELDS } = require('../utils/catalogDifferences');
const { findOrCreateDaySession } = require('../services/daySession');
// Story 19.8 — shared normalizers (reject-to-null; INTEGER columns can't 500 on a
// decimal / non-numeric / out-of-INT4 input). normalizeLanguage moved here too.
const { normalizeInt, normalizeDurationSeconds, normalizeLanguage, normalizeMode, normalizeText } = require('../utils/normalize');

const normalizeCapo = (value) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) return null;
  return parsed;
};


// Story 17.1: look up the user's existing song that collides with (title, artist)
// on the SAME key as the unique index (utils/songIdentity).
// Used to enrich the 409 body so the front (17.2) can point at the existing song.
// Scoped to userUid -> no cross-user existence oracle. title/artist passed in are
// already trimmed (normalizeText). excludeUid skips the row being edited (update).
function findExistingByTitleArtist(userUid, title, artist, excludeUid) {
  const and = [{ userUid }, sameTitle(title), sameArtist(artist)];
  if (excludeUid) and.push({ uid: { [Op.ne]: excludeUid } });
  return Song.findOne({ where: { [Op.and]: and } });
}

// Story 17.1: map a unique-constraint violation (23505 -> SequelizeUniqueConstraintError,
// from the functional index songs_user_uid_title_artist_ci) to a typed 409 the front
// can parse, best-effort attaching the existing song. Never throws (a failed lookup
// still yields the 409 with song: null). Returns true if it handled the error.
async function respondDuplicateSong(res, error, userUid, title, artist, excludeUid) {
  if (!error || error.name !== 'SequelizeUniqueConstraintError') return false;
  const existing = await findExistingByTitleArtist(userUid, title, artist, excludeUid).catch(() => null);
  res.status(409).json({
    error: 'duplicate_song',
    message: 'A song with this title and artist already exists',
    song: existing,
  });
  return true;
}

// GET all songs for logged-in user
const getAllSongs = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    const songs = await Song.findAll({
      where: { userUid: userId },
      order: [['createdAt', 'DESC']]
    });
    res.json(songs);
  } catch (error) {
    logger.error('Error fetching songs:', error);
    next(createError(500, 'Error fetching songs'));
  }
};

// GET single song by uid
const getSong = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    // Scoped lookup (story 7.5): another user's uid and an unknown uid get the
    // same 404 — closes the IDOR and the existence oracle.
    if (!isUuid(req.params.uid)) {
      return next(createError(404, 'Song not found'));
    }
    const song = await Song.findOne({ where: { uid: req.params.uid, userUid: userId } });
    if (!song) {
      return next(createError(404, 'Song not found'));
    }
    // Story 21.1: enrich with the Catalog source link + drift flag when this Song is a
    // Catalog copy AND the source is still PUBLISHED. Read is NON-scoped by userUid (§3:
    // a Catalog entry is shared). A draft/absent source yields no `sourceCatalog` (do not
    // leak a draft's existence, and offer no dead link/refresh).
    if (song.sourceCatalogUid) {
      // Graceful degradation: a failed source lookup omits the sourceCatalog block rather
      // than 500-ing the whole read — but it must NOT be silent (else a DB fault looks
      // exactly like "no source"). Log it.
      const catalog = await CatalogSong.findByPk(song.sourceCatalogUid)
        .catch((e) => { logger.error('getSong: catalog source lookup failed', e); return null; });
      if (catalog && catalog.publishedAt != null) {
        // #255: the banner needs the entry to have changed since the copy's stamp AND a real
        // conflict (a shared field with a value on both sides that differs). What the copy only
        // lacks (empty fields, official links) is filled by the Catalog, never asked about.
        const changed = song.sourceCatalogSyncedAt == null
          || new Date(catalog.updatedAt) > new Date(song.sourceCatalogSyncedAt);
        const drift = changed && copySync(song, catalog).conflict;
        return res.json({ ...song.toJSON(), sourceCatalog: { uid: catalog.uid, updatedAt: catalog.updatedAt, drift } });
      }
    }
    res.json(song);
  } catch (error) {
    logger.error('Error fetching song:', error);
    next(createError(500, 'Error fetching song'));
  }
};

// The user's own Catalog copy and its published entry, for Refresh and Keep mine — or null
// once the answer is sent: 401, a 404 for not-yours or unknown (scoped, 7.5), a 409
// "not_from_catalog", or a 409 "source_unavailable" (entry deleted or unpublished).
async function ownCatalogCopy(req, res, next) {
  const userId = req.session.user;
  if (!userId) {
    next(createError(401, 'Unauthorized'));
    return null;
  }
  const song = isUuid(req.params.uid) ? await Song.findOne({ where: { uid: req.params.uid, userUid: userId } }) : null;
  if (!song) {
    next(createError(404, 'Song not found'));
    return null;
  }
  if (!song.sourceCatalogUid) {
    res.status(409).json({ error: 'not_from_catalog', message: 'This song was not added from the Catalog' });
    return null;
  }
  const catalog = await CatalogSong.findByPk(song.sourceCatalogUid);
  if (!catalog || catalog.publishedAt == null) {
    res.status(409).json({ error: 'source_unavailable', message: 'The source is no longer available in the Catalog' });
    return null;
  }
  return { song, catalog };
}

// POST /api/songs/:uid/refresh-from-catalog (story 21.1) — pull the current Catalog
// version into this copy: overwrite the INTRINSIC fields, PRESERVE personal + identity.
const refreshSongFromCatalog = async (req, res, next) => {
  try {
    const copy = await ownCatalogCopy(req, res, next);
    if (!copy) return; // the copy is left untouched
    const { song, catalog } = copy;
    // Overwrite ONLY the compared fields — the ones Merge and the banner compare (identity
    // title/artist/album and all personal fields are left untouched). Cloned so the copy never
    // shares a reference with the shared Catalog entry (mirror buildSongFromCatalog).
    const updates = { sourceCatalogSyncedAt: catalog.updatedAt };
    for (const { field } of COMPARED_FIELDS) updates[field] = structuredClone(catalog[field] ?? null);
    // Only the Catalog's own (marked) links are replaced: the user's links stay (#110).
    updates.streamingLinks = refreshedLinks(song.streamingLinks, catalog.streamingLinks);

    const updated = await song.update(updates);
    res.json(updated);
  } catch (error) {
    logger.error('Error refreshing song from catalog:', error);
    next(createError(500, 'Error refreshing from catalog'));
  }
};

// POST /api/songs/:uid/keep-mine (#235): the owner keeps their own values. The song is
// stamped with its entry's current version, so the "different values" banner goes away
// until the entry changes again. No value is touched.
const keepSongValues = async (req, res, next) => {
  try {
    const copy = await ownCatalogCopy(req, res, next);
    if (!copy) return;
    const updated = await copy.song.update({ sourceCatalogSyncedAt: copy.catalog.updatedAt });
    res.json(updated);
  } catch (error) {
    logger.error('Error keeping song values:', error);
    next(createError(500, 'Error keeping your values'));
  }
};

// POST create new song
const createSong = async (req, res, next) => {
  // Hoisted so the catch can map a duplicate-key error to a typed 409 (story 17.1).
  let normalizedTitle;
  let normalizedArtist;
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    const { title, bpm, durationSeconds, key, capo, notes, instrument, artist, album, language, genre, pitchStandard, instrumentTuning, technique, instrumentLinks, instrumentDifficulty, myInstrumentUid, lastPlayed, streamingLinks, timeSignature, mode, catalogSuggestion } = req.body || {};

    const linksError = songlistLinksError(streamingLinks) || instrumentLinksError(instrumentLinks);
    if (linksError) return next(createError(400, linksError));

    normalizedTitle = normalizeText(title);

    // Trim before the required check so a whitespace-only title is a 400, not a
    // song stored with a stray-space title (title is NOT NULL).
    if (!normalizedTitle) {
      return next(createError(400, 'Title is required'));
    }

    normalizedArtist = normalizeText(artist);
    const normalizedAlbum = normalizeText(album);

    const normalizedCapo = normalizeCapo(capo);

    const normalizedDuration = normalizeDurationSeconds(durationSeconds);

    const normalizedLanguage = normalizeLanguage(language);
    const normalizedBpm = normalizeInt(bpm, { min: 1, max: 1000 });
    const normalizedPitch = normalizeInt(pitchStandard, { min: 380, max: 500 });

    const song = await Song.create({
      userUid: userId,
      title: normalizedTitle,
      bpm: normalizedBpm !== undefined ? normalizedBpm : null,
      durationSeconds: normalizedDuration !== undefined ? normalizedDuration : null,
      key,
      capo: normalizedCapo !== undefined ? normalizedCapo : null,
      notes,
      instrument,
      instrumentLinks,
      instrumentDifficulty,
      instrumentTuning,
      artist: normalizedArtist !== undefined ? normalizedArtist : null,
      album: normalizedAlbum !== undefined ? normalizedAlbum : null,
      language: normalizedLanguage !== undefined ? normalizedLanguage : null,
      genre,
      // undefined (absent) -> the column default (440); a present-but-invalid value
      // folds to null (reject-to-null); a valid value is kept. Mirrors the old bare
      // `pitchStandard` shorthand, now normalized (story 19.8).
      pitchStandard: normalizedPitch,
      technique,
      myInstrumentUid,
      lastPlayed: lastPlayed ? new Date(lastPlayed) : null,
      streamingLinks,
      timeSignature,
      mode: normalizeMode(mode) ?? null, // canonical casing so the Mode select matches (21.x)
      catalogSuggestion: catalogSuggestion === 'suggested' ? 'suggested' : 'private' // #211
    });

    res.status(201).json(song);
  } catch (error) {
    // Story 17.1: a duplicate (title, artist) for this user -> typed 409, not 500.
    if (await respondDuplicateSong(res, error, req.session.user, normalizedTitle, normalizedArtist).catch(() => false)) {
      return;
    }
    logger.error('Error creating song:', error);
    next(createError(500, 'Error creating song'));
  }
};

// #211: the owner's checkbox moves a song between `private` and `suggested`. The form keeps a
// rejected song's state as it is (`rejected`, shown checked) on every autosave, so `suggested`
// only ever comes from the owner clicking the box — after a rejection, that suggests it again
// (a quick uncheck + check may never send the `private` in between). A client never sets
// `rejected` (a curator's decision). A song linked to the Catalog is in it: its state is frozen
// (no checkbox; it decides the banner's wording).
const nextCatalogSuggestion = (song, requested) => {
  if (song.sourceCatalogUid) return song.catalogSuggestion;
  if (requested === 'private' || requested === 'suggested') return requested;
  return song.catalogSuggestion;
};

// PUT update song
const updateSong = async (req, res, next) => {
  // Hoisted so the catch can map a duplicate-key error to a typed 409 (story 17.1),
  // using the values that WOULD have been persisted (trimmed, with the existing
  // song as fallback when a field is absent from the payload).
  let song;
  let normalizedTitle;
  let normalizedArtist;
  let userId;
  try {
    userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    // Scoped lookup (story 7.5): not-found and not-yours both 404 — no ownership 403.
    if (!isUuid(req.params.uid)) {
      return next(createError(404, 'Song not found'));
    }
    song = await Song.findOne({ where: { uid: req.params.uid, userUid: userId } });
    if (!song) {
      return next(createError(404, 'Song not found'));
    }

    const { title, bpm, durationSeconds, key, capo, notes, instrument, artist, album, language, genre, pitchStandard, instrumentTuning, technique, instrumentLinks, instrumentDifficulty, myInstrumentUid, lastPlayed, streamingLinks, timeSignature, mode, catalogSuggestion } = req.body || {};

    const linksError = songlistLinksError(streamingLinks) || instrumentLinksError(instrumentLinks);
    if (linksError) return next(createError(400, linksError));

    normalizedTitle = normalizeText(title);
    normalizedArtist = normalizeText(artist);
    const normalizedAlbum = normalizeText(album);

    const normalizedCapo = normalizeCapo(capo);

    const normalizedDuration = normalizeDurationSeconds(durationSeconds);

    const normalizedLanguage = normalizeLanguage(language);
    const normalizedBpm = normalizeInt(bpm, { min: 1, max: 1000 });
    const normalizedPitch = normalizeInt(pitchStandard, { min: 380, max: 500 });
    const normalizedMode = normalizeMode(mode); // undefined = absent (partial PUT) → keep existing

    await song.update({
      // normalizeText -> undefined (absent) / null (whitespace-only) / trimmed
      // string. `||` keeps the existing title for both undefined and null,
      // preserving the old `title || song.title` semantics on the trimmed value.
      title: normalizedTitle || song.title,
      bpm: normalizedBpm !== undefined ? normalizedBpm : song.bpm,
      durationSeconds: normalizedDuration !== undefined ? normalizedDuration : song.durationSeconds,
      key: key !== undefined ? key : song.key,
      capo: normalizedCapo !== undefined ? normalizedCapo : song.capo,
      notes: notes !== undefined ? notes : song.notes,
      instrument: instrument !== undefined ? instrument : song.instrument,
      artist: normalizedArtist !== undefined ? normalizedArtist : song.artist,
      album: normalizedAlbum !== undefined ? normalizedAlbum : song.album,
      language: normalizedLanguage !== undefined ? normalizedLanguage : song.language,
      genre: genre !== undefined ? genre : song.genre,
      pitchStandard: normalizedPitch !== undefined ? normalizedPitch : song.pitchStandard,
      instrumentTuning: instrumentTuning !== undefined ? instrumentTuning : song.instrumentTuning,
      technique: technique !== undefined ? technique : song.technique,
      instrumentLinks: instrumentLinks !== undefined ? instrumentLinks : song.instrumentLinks,
      instrumentDifficulty: instrumentDifficulty !== undefined ? instrumentDifficulty : song.instrumentDifficulty,
      lastPlayed: lastPlayed ? new Date(lastPlayed) : song.lastPlayed,
      myInstrumentUid: myInstrumentUid !== undefined ? myInstrumentUid : song.myInstrumentUid,
      streamingLinks: streamingLinks !== undefined ? streamingLinks : song.streamingLinks,
      timeSignature: timeSignature !== undefined ? timeSignature : song.timeSignature,
      mode: normalizedMode !== undefined ? normalizedMode : song.mode,
      catalogSuggestion: nextCatalogSuggestion(song, catalogSuggestion)
    });

    res.json(song);
  } catch (error) {
    // Story 17.1: an edit that collides with another of the user's songs on
    // (title, artist) -> typed 409, not 500. The effective values mirror the
    // update payload (trimmed, existing song as fallback), excluding this row.
    const effectiveTitle = normalizedTitle || (song && song.title);
    const effectiveArtist = normalizedArtist !== undefined ? normalizedArtist : (song && song.artist);
    if (
      effectiveTitle &&
      (await respondDuplicateSong(res, error, userId, effectiveTitle, effectiveArtist, req.params.uid).catch(() => false))
    ) {
      return;
    }
    logger.error('Error updating song:', error);
    next(createError(500, 'Error updating song'));
  }
};

// A song's instruments as a list: older rows hold a single text, imported ones none.
const instrumentsOf = (song) => {
  if (Array.isArray(song.instrument)) return song.instrument;
  return song.instrument ? [song.instrument] : [];
};

// #71: adds one instrument type to several of the user's songs, all or none. Each song keeps its
// other instruments (and their tuning, difficulty and links); one already having it is counted,
// not changed. The rows are locked for the transaction, so a concurrent edit can't lose an add.
const addInstrumentToSongs = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }
    const { songUids, instrument } = req.body || {};
    if (!Array.isArray(songUids) || songUids.length === 0) {
      return next(createError(400, 'songUids must be a non-empty list'));
    }
    // Any non-empty text, as editing a song accepts: the interface offers the instrument type
    // list, and the server keeps no copy of it (#71, no second source of truth).
    if (typeof instrument !== 'string' || instrument.trim() === '') {
      return next(createError(400, 'instrument must be a non-empty text'));
    }
    if (!songUids.every(isUuid)) {
      return next(createError(404, 'Song not found'));
    }

    const type = instrument.trim();

    const result = await sequelize.transaction(async (transaction) => {
      const songs = await Song.findAll({ where: { uid: songUids, userUid: userId }, transaction, lock: true });
      // Someone else's song and an unknown one get the same 404 (no existence oracle, as getSong).
      if (songs.length !== new Set(songUids).size) {
        throw createError(404, 'Song not found');
      }
      let added = 0;
      let alreadyHad = 0;
      for (const song of songs) {
        const instruments = instrumentsOf(song);
        if (instruments.includes(type)) {
          alreadyHad += 1;
        } else {
          await song.update({ instrument: [...instruments, type] }, { transaction });
          added += 1;
        }
      }
      return { added, alreadyHad, songs: songs.map(song => song.toJSON()) };
    });
    res.json(result);
  } catch (error) {
    if (error.status) return next(error);
    logger.error('Error adding an instrument to songs:', error);
    next(createError(500, 'Error adding an instrument to songs'));
  }
};

// DELETE song
const deleteSong = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    // Scoped lookup (story 7.5): not-found and not-yours both 404 — no ownership 403.
    if (!isUuid(req.params.uid)) {
      return next(createError(404, 'Song not found'));
    }
    const song = await Song.findOne({ where: { uid: req.params.uid, userUid: userId } });
    if (!song) {
      return next(createError(404, 'Song not found'));
    }

    // Deleting the song cascades to its PlaylistSongs join rows via the FK
    // (Story 5.7) — no manual playlist cleanup needed anymore (was Story 5.6).
    await song.destroy();
    res.json({ message: 'Song deleted successfully' });
  } catch (error) {
    logger.error('Error deleting song:', error);
    next(createError(500, 'Error deleting song'));
  }
};

// POST mark song as played — also feeds the practice journal (story 4.1, FR21):
// the click creates or completes the day's session for the played instrument and
// adds the song as an entry. FR21 amended (story 6.1 / FR24): when the song has a
// duration, the entry is PRE-FILLED with it (in minutes) instead of being a
// no-minutes entry, and re-marking the same song accrues that duration onto the
// existing entry (AC4) — the pre-fill is only an initial value, still editable
// afterwards. A song without a duration keeps the original no-minutes behaviour.
// The day is the CLIENT's local date (FR19): the server no longer stamps the day
// from its own clock.
const markSongPlayed = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    const { instrumentUid, instrumentType, playedOn } = req.body || {};

    // The client-local day is required and validated like a session date (FR19)
    if (typeof playedOn !== 'string' || !DATE_PATTERN.test(playedOn) || !isValidCalendarDate(playedOn)) {
      return next(createError(400, 'playedOn (local date) is required as a valid YYYY-MM-DD date'));
    }
    if (playedOn < MIN_DATE) {
      return next(createError(400, 'playedOn must be 1900-01-01 or later'));
    }
    if (playedOn > maxAllowedDate()) {
      return next(createError(400, 'playedOn cannot be in the future'));
    }

    // Scoped lookup (story 7.5): not-found and not-yours both 404 — no ownership 403.
    if (!isUuid(req.params.uid)) {
      return next(createError(404, 'Song not found'));
    }
    const song = await Song.findOne({ where: { uid: req.params.uid, userUid: userId } });
    if (!song) {
      return next(createError(404, 'Song not found'));
    }

    // A provided instrument reference must belong to the user (story 7.5): an
    // unowned/unknown instrumentUid is a 404, not silently persisted on the play.
    if (instrumentUid) {
      const ownedInstrument = await Instrument.findOne({ where: { uid: instrumentUid, userUid: userId } });
      if (!ownedInstrument) {
        return next(createError(404, 'Instrument not found'));
      }
    }

    let trimmedInstrument = typeof instrumentType === 'string' ? instrumentType.trim() : '';
    // Defensive: an out-of-range instrument (length / NUL byte) would throw on
    // PracticeSession.create INSIDE the transaction and roll back the play too,
    // losing it (pre-4.1 the play was always recorded). Drop the session step
    // for such input rather than 500 — the play stays durable.
    if (trimmedInstrument.length > 255 || trimmedInstrument.includes(String.fromCharCode(0))) {
      trimmedInstrument = '';
    }

    // Atomicity: the session, its entry and the linked play move together.
    // Order (4.2): the session entry is created/found FIRST so the play can
    // link to it (sessionItemUid) — deleting the session/entry then cascades
    // the play away, keeping the derived "last played" honest (FR23).
    // #250: noDuration — the song has no duration and its session entry has no minutes, so the page
    // can say why the session shows 0 for it. Never set without a session entry (no instrument).
    const { songPlay, noDuration } = await sequelize.transaction(async (transaction) => {
      // Stamp the play on the CLIENT day (FR19/AC5) but keep the server's
      // current time-of-day so successive marks stay orderable — the per-
      // instrument "last played" sort relies on distinct playedAt values.
      // Using playedOn as the UTC date part guarantees the play's UTC day
      // (what the 3.3 heatmap projection derives) equals the session day, so
      // no cell is double-lit. The time-of-day never dates the day, only
      // breaks ties.
      const playedAt = new Date(`${playedOn}T${new Date().toISOString().slice(11)}`);

      // FR24: the song's duration pre-fills the journal entry, in whole minutes
      // (null when the song has no usable duration).
      const playedDuration = playMinutes(song.durationSeconds);

      // A session carries exactly one instrument (FR7), so feeding the journal
      // requires one. A play without an instrument (bulk mark with no active
      // filter) is still recorded below, but creates no session/entry and stays
      // standalone (sessionItemUid null).
      let sessionItemUid = null;
      let entryWithoutMinutes = false;
      if (trimmedInstrument) {
        // #5: the unique session of that day and instrument, created if needed
        const [session] = await findOrCreateDaySession(
          { userUid: userId, date: playedOn, instrumentType: trimmedInstrument },
          transaction
        );

        // No duplicate entry (AC4): reuse the entry if the song is already there
        let item = await SessionItem.findOne({
          where: { sessionUid: session.uid, songUid: song.uid },
          transaction,
        });
        if (!item) {
          const position = await SessionItem.count({ where: { sessionUid: session.uid }, transaction });
          item = await SessionItem.create({
            sessionUid: session.uid,
            songUid: song.uid,
            topicUid: null,
            label: song.title, // FR4: server-side snapshot, survives a song deletion
            minutes: playedDuration, // FR21 amended: pre-fill with the song's duration (null when it has none)
            note: null,
            position,
          }, { transaction });
        } else if (playedDuration !== null) {
          // AC4: same song re-marked — no duplicate entry, but accrue the song's
          // duration onto the existing entry (session merge rules, issue #5).
          await item.update({ minutes: sumMinutes(item.minutes, playedDuration) }, { transaction });
        }
        sessionItemUid = item.uid;
        entryWithoutMinutes = playedDuration === null && !Number.isInteger(item.minutes);
        // Epic 8: the session total is no longer a stored field — it derives
        // from the entries' minutes (heatmap sums SessionItem.minutes). The
        // entry created/accrued above is all that's needed; nothing else to sync.
      }

      const created = await SongPlay.create({
        songUid: song.uid,
        instrumentUid: instrumentUid || null,
        instrumentType: trimmedInstrument || null,
        playedAt,
        sessionItemUid, // link to the journal entry (4.2), null when standalone
      }, { transaction });
      return { songPlay: created, noDuration: entryWithoutMinutes };
    });

    // lastPlayed coherence is story 4.2 — left as the existing fallback for now
    await song.update({ lastPlayed: new Date() });

    const play = typeof songPlay.toJSON === 'function' ? songPlay.toJSON() : songPlay;
    res.status(201).json({ ...play, noDuration });
  } catch (error) {
    logger.error('Error marking song as played:', error);
    next(createError(500, 'Error marking song as played'));
  }
};

// GET /api/songs/last-plays (#244): the Songlist's plays in ONE request instead of one per song.
// Only what the list shows and sorts by: each song's latest play per instrument TYPE (the list
// filters by type, never by a precise instrument); a play without instrument (NULL) is a group
// of its own. Grouped by song, most recent first; a song never played is absent. A song's page
// keeps getSongPlays for its whole history.
const LAST_PLAYS_SQL = `
  SELECT uid, "songUid", "instrumentType", "instrumentUid", "playedAt"
    FROM (
      SELECT DISTINCT ON (p."songUid", p."instrumentType")
             p.uid, p."songUid", p."instrumentType", p."instrumentUid", p."playedAt"
        FROM "SongPlays" p
        JOIN "Songs" s ON s.uid = p."songUid"
       WHERE s.user_uid = :userUid
       ORDER BY p."songUid", p."instrumentType", p."playedAt" DESC, p.uid
    ) latest
   ORDER BY "songUid", "playedAt" DESC
`;
const getLastPlays = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }
    const rows = await sequelize.query(LAST_PLAYS_SQL, { type: 'SELECT', replacements: { userUid: userId } });
    const bySong = {};
    for (const play of rows) (bySong[play.songUid] ||= []).push(play);
    res.json(bySong);
  } catch (error) {
    logger.error('Error fetching last plays:', error);
    next(createError(500, 'Error fetching last plays'));
  }
};

// GET song plays history
const getSongPlays = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    // Scoped lookup (story 7.5): not-found and not-yours both 404 — no ownership 403.
    if (!isUuid(req.params.uid)) {
      return next(createError(404, 'Song not found'));
    }
    const song = await Song.findOne({ where: { uid: req.params.uid, userUid: userId } });
    if (!song) {
      return next(createError(404, 'Song not found'));
    }

    const plays = await SongPlay.findAll({
      where: { songUid: song.uid },
      order: [['playedAt', 'DESC']],
    });

    res.json(plays);
  } catch (error) {
    logger.error('Error fetching song plays:', error);
    next(createError(500, 'Error fetching song plays'));
  }
};

// GET lookup metadata for a song (bpm/key/genres/album)
const lookupSongMetadata = async (req, res, next) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return next(createError(401, 'Unauthorized'));
    }

    const { title, artist } = req.query;
    if (!title || !artist) {
      return next(createError(400, 'title and artist are required'));
    }

    const metadata = await fetchSongMetadata({ title, artist });
    res.json(metadata);
  } catch (error) {
    logger.error('Error looking up song metadata:', error);
    next(createError(500, 'Error looking up song metadata'));
  }
};

module.exports = {
  getAllSongs,
  getSong,
  refreshSongFromCatalog,
  keepSongValues,
  createSong,
  updateSong,
  deleteSong,
  addInstrumentToSongs,
  markSongPlayed,
  getSongPlays,
  getLastPlays,
  lookupSongMetadata,
};

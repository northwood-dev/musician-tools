'use strict';

// #247 — fill the missing song durations, once.
//
// MANUAL one-off script, never wired to the deploy. Dry-run by default; each phase is run on
// purpose, in this order, because each reads what the previous one wrote:
//
//   cd backend
//   NODE_ENV=development node scripts/fill-durations.js --phase=catalog            # dry-run
//   NODE_ENV=development node scripts/fill-durations.js --phase=catalog --apply
//   NODE_ENV=development node scripts/fill-durations.js --phase=copies [--apply]
//   NODE_ENV=development node scripts/fill-durations.js --phase=sessions [--apply]
//
// - catalog  : a Catalog entry with no duration gets the duration of its reference recording,
//              read from its Deezer link (#248).
// - copies   : a Songlist copy with no duration gets its entry's duration (#248).
// - sessions : a past session entry with no minutes, made by Mark as played, gets the minutes
//              Mark as played would have written (#249).
//
// Only empty values are ever filled: a second run finds nothing left to do.
//
// Writing is REFUSED unless the resolved database host is local, or --allow-remote is passed
// (same guard as scripts/seed-catalog.js, keyed on the host, not on NODE_ENV).

const { isLocalHost } = require('../utils/localDatabase');
const { QueryTypes } = require('sequelize');
const { normalizeDurationSeconds } = require('../utils/normalize');
const { COMPARED_FIELDS, sameValuesSql } = require('../utils/catalogDifferences');
const { playMinutes } = require('../utils/sessionMerge');

const PHASES = ['catalog', 'copies', 'sessions'];
const KNOWN_FLAGS = ['--apply', '--allow-remote'];

class ArgsError extends Error {}

function parseArgs(argv) {
  const unknown = argv.filter(a => !KNOWN_FLAGS.includes(a) && !a.startsWith('--phase='));
  if (unknown.length) {
    throw new ArgsError(`Argument non reconnu : ${unknown.join(' ')} — attendus : --phase=${PHASES.join('|')}, ${KNOWN_FLAGS.join(', ')}`);
  }
  const given = argv.filter(a => a.startsWith('--phase='));
  if (given.length > 1) throw new ArgsError(`--phase est spécifié plusieurs fois : ${given.join(' ')}`);
  if (!given.length) throw new ArgsError(`Phase manquante : --phase=${PHASES.join('|')}, dans cet ordre`);
  const phase = given[0].slice('--phase='.length);
  if (!PHASES.includes(phase)) throw new ArgsError(`Phase inconnue : « ${phase} » — attendues : ${PHASES.join(', ')}`);
  return { phase, apply: argv.includes('--apply'), allowRemote: argv.includes('--allow-remote') };
}

// Writing is refused on a database that isn't on this machine unless --allow-remote says it is
// the intended target. Keyed on the host the connection resolved to (see seed-catalog.js).
function writeRefusal(host, { apply, allowRemote }, target = host) {
  if (!apply || isLocalHost(host) || allowRemote) return null;
  return `REFUS : écriture demandée sur une base DISTANTE (${target}). Relancez avec --allow-remote si c'est bien la cible.`;
}

// --- Phase catalog (#248) ----------------------------------------------------

// The entry's Deezer link: { trackId } for a track link (`deezer.com/track/123`, with or without
// a locale such as `/fr/` or `/fr-fr/`, query string ignored), { short: true } for a short link
// (`link.deezer.com/s/…`, which hides the id behind a redirect), or null. The accepted forms are
// those of the Catalog's link rule (utils/streamingLinks).
function deezerLink(streamingLinks) {
  const links = Array.isArray(streamingLinks) ? streamingLinks : [];
  for (const link of links) {
    const url = String((link && link.url) || '');
    const match = /deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?track\/(\d+)/i.exec(url);
    if (match) return { trackId: match[1] };
    if (/^https:\/\/link\.deezer\.com\/s\//i.test(url)) return { short: true };
  }
  return null;
}

// A row is filled by `write` (on --apply only); a value filled since the read, or a refused
// write, makes it skipped with its reason. One failure never stops the batch.
async function fillRow(row, { apply, write, raceReason }) {
  try {
    if (apply && !(await write())) {
      Object.assign(row, { status: 'skipped', reason: raceReason });
      return;
    }
  } catch (error) {
    Object.assign(row, { status: 'skipped', reason: `écriture refusée (${(error && error.message) || error})` });
    return;
  }
  row.status = 'filled';
}

// One entry at a time, in order: every entry gets a row in the report, filled or skipped with
// its reason, and one failure never stops the batch. `fetchTrack(id)` answers the Deezer track
// API's JSON. `pause` spaces the calls (Deezer allows 50 requests per 5 s).
async function runCatalogPhase({ store, fetchTrack, apply = false, pause = async () => {} }) {
  const rows = [];
  const entries = await store.catalogWithoutDuration();
  for (const [index, { uid, artist, title, streamingLinks }] of entries.entries()) {
    const row = { artist, title };
    rows.push(row);
    const link = deezerLink(streamingLinks);
    if (!link) { Object.assign(row, { status: 'skipped', reason: 'pas de lien Deezer' }); continue; }
    if (link.short) { Object.assign(row, { status: 'skipped', reason: 'lien Deezer court (link.deezer.com) : à remplir à la main' }); continue; }
    const { trackId } = link;
    row.trackId = trackId;
    if (index > 0) await pause();
    let answer;
    try {
      answer = await fetchTrack(trackId);
    } catch (error) {
      Object.assign(row, { status: 'skipped', reason: `erreur réseau (${(error && error.message) || error})` });
      continue;
    }
    if (!answer || answer.error) {
      Object.assign(row, { status: 'skipped', reason: `lien Deezer mort (${(answer && answer.error && answer.error.message) || 'réponse vide'})` });
      continue;
    }
    row.deezer = [answer.artist && answer.artist.name, answer.title].filter(Boolean).join(' — ');
    const seconds = normalizeDurationSeconds(answer.duration);
    if (seconds == null) { Object.assign(row, { status: 'skipped', reason: 'pas de durée sur Deezer' }); continue; }
    row.seconds = seconds;
    // The entry's empty copies move with it, in the same transaction: only then do we know
    // which were up to date with the entry BEFORE it changed. One of those that equals its
    // entry once filled gets its stamp moved to the new version (no banner); every other copy
    // keeps its stamp — an already pending banner stays, a real difference shows.
    let copies;
    try {
      copies = (await store.emptyCopiesOf(uid, seconds))
        .map(c => ({ uid: c.uid, stamp: !!(c.upToDate && c.sameOnceFilled) }));
    } catch (error) {
      Object.assign(row, { status: 'skipped', reason: `lecture des copies refusée (${(error && error.message) || error})` });
      continue;
    }
    row.copies = copies.length;
    row.banners = copies.filter(c => !c.stamp).length;
    await fillRow(row, { apply, write: () => store.setCatalogDuration(uid, seconds, copies), raceReason: 'durée remplie entre-temps' });
  }
  const report = tally(rows);
  const filled = rows.filter(r => r.status === 'filled');
  report.copies = filled.reduce((sum, r) => sum + r.copies, 0);
  report.banners = filled.reduce((sum, r) => sum + r.banners, 0);
  return report;
}

function tally(rows) {
  return {
    rows,
    filled: rows.filter(r => r.status === 'filled').length,
    skipped: rows.filter(r => r.status === 'skipped').length,
  };
}

// --- Phase copies (#248) -----------------------------------------------------

// What the catalog phase can't reach: an empty Songlist copy of an entry that ALREADY had a
// duration. The entry doesn't change, so the copy's stamp is left alone: it was up to date or
// not, and filling a value equal to the entry's changes nothing to that.
async function runCopiesPhase({ store, apply = false }) {
  const rows = [];
  for (const { uid, artist, title, seconds } of await store.copiesWithoutDuration()) {
    const row = { artist, title, seconds };
    rows.push(row);
    await fillRow(row, { apply, write: () => store.fillCopy(uid), raceReason: 'durée remplie entre-temps' });
  }
  return tally(rows);
}

// --- Phase sessions (#249) --------------------------------------------------------

// A past session entry with no minutes gets what Mark as played would have written had the song
// had a duration: each Mark as played play linked to the entry adds the song's duration in whole
// minutes (the same rounding, playMinutes).
// An entry added by hand on the Sessions page also gets a linked play, written by the journal
// (at noon, with no instrument): such an entry had its minutes left empty on purpose and is
// never touched — in doubt, even when the song was marked played into it afterwards.
async function runSessionsPhase({ store, apply = false }) {
  const rows = [];
  for (const { uid, artist, title, durationSeconds, plays, journalPlays } of await store.sessionEntriesWithoutMinutes()) {
    const row = { artist, title, plays };
    rows.push(row);
    if (journalPlays) { Object.assign(row, { status: 'skipped', reason: 'ajoutée à la main' }); continue; }
    if (!plays) { Object.assign(row, { status: 'skipped', reason: 'aucune écoute Mark as played' }); continue; }
    if (durationSeconds == null) { Object.assign(row, { status: 'skipped', reason: 'chanson sans durée' }); continue; }
    const perPlay = playMinutes(durationSeconds);
    if (perPlay == null) { Object.assign(row, { status: 'skipped', reason: 'durée de moins de 30 s' }); continue; }
    row.minutes = perPlay * plays;
    await fillRow(row, { apply, write: () => store.setEntryMinutes(uid, row.minutes), raceReason: 'minutes remplies entre-temps' });
  }
  return tally(rows);
}

// --- The real store ------------------------------------------------------------
//
// Every write re-checks « still empty » in its WHERE: a value filled since the read (by a
// curator, a user, or another run) is never overwritten, and is reported as skipped.
// The SQL here can't be seen by the Jest tests (mocked store): checked on the dev Postgres.

// A play the Sessions page wrote for an entry added by hand (practicesessioncontroller,
// createJournalPlays): at noon UTC sharp, with no instrument. Mark as played keeps the server's
// time of day, so its plays never land on 12:00:00.000 in practice. A session whose date is
// changed rewrites all its plays to noon: they then count as the journal's, and the entry is
// left alone — the safe side.
const JOURNAL_PLAY = `(p."playedAt" AT TIME ZONE 'UTC')::time = time '12:00:00' AND p."instrumentUid" IS NULL`;

function sqlStore(sequelize) {
  const select = (sql, replacements, transaction) =>
    sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });

  // A row as it will be once filled: its own compared fields, the new duration. Applied to
  // BOTH the copy and its entry — the entry has no duration yet either, and comparing a filled
  // copy with the still-empty entry would call every copy different.
  const filled = alias => COMPARED_FIELDS
    .map(({ column }) => (column === 'duration_seconds' ? 'CAST(:seconds AS integer)' : `${alias}.${column}`) + ` AS ${column}`)
    .join(', ');

  return {
    catalogWithoutDuration: () => select(
      `SELECT uid, artist, title, streaming_links AS "streamingLinks"
         FROM "CatalogSongs" WHERE duration_seconds IS NULL
        ORDER BY lower(artist), lower(title)`),

    // Up to date = the same test as the song page's banner (stamp present and not older than
    // the entry). The entry still has no duration here, hence the new one passed in.
    emptyCopiesOf: (uid, seconds) => select(
      `SELECT s.uid,
              (s.source_catalog_synced_at IS NOT NULL AND s.source_catalog_synced_at >= c."updatedAt") AS "upToDate",
              (SELECT ${sameValuesSql('f', 'e')} FROM (SELECT ${filled('s')}) f, (SELECT ${filled('c')}) e) AS "sameOnceFilled"
         FROM "Songs" s JOIN "CatalogSongs" c ON c.uid = s.source_catalog_uid
        WHERE c.uid = :uid AND s.duration_seconds IS NULL`, { uid, seconds }),

    setCatalogDuration: (uid, seconds, copies) => sequelize.transaction(async transaction => {
      // Millisecond precision, as Sequelize writes it: the stamp copied onto the copies below
      // travels through a JS Date (milliseconds), and must equal the entry's date exactly.
      const [entry] = await select(
        `UPDATE "CatalogSongs" SET duration_seconds = :seconds, "updatedAt" = date_trunc('milliseconds', now())
          WHERE uid = :uid AND duration_seconds IS NULL RETURNING "updatedAt"`, { uid, seconds }, transaction);
      if (!entry) return false;
      for (const copy of copies) {
        await select(
          `UPDATE "Songs"
              SET duration_seconds = :seconds, "updatedAt" = now(),
                  source_catalog_synced_at = CASE WHEN :stamp THEN CAST(:version AS timestamptz) ELSE source_catalog_synced_at END
            WHERE uid = :songUid AND source_catalog_uid = :uid AND duration_seconds IS NULL
           RETURNING uid`,
          { seconds, uid, songUid: copy.uid, stamp: !!copy.stamp, version: entry.updatedAt }, transaction);
      }
      return true;
    }),

    copiesWithoutDuration: () => select(
      `SELECT s.uid, s.artist, s.title, c.duration_seconds AS seconds
         FROM "Songs" s JOIN "CatalogSongs" c ON c.uid = s.source_catalog_uid
        WHERE s.duration_seconds IS NULL AND c.duration_seconds IS NOT NULL
        ORDER BY lower(s.artist), lower(s.title), s.uid`),

    sessionEntriesWithoutMinutes: () => select(
      `SELECT i.uid, s.artist, s.title, s.duration_seconds AS "durationSeconds",
              (SELECT count(*)::int FROM "SongPlays" p WHERE p."sessionItemUid" = i.uid AND NOT (${JOURNAL_PLAY})) AS plays,
              (SELECT count(*)::int FROM "SongPlays" p WHERE p."sessionItemUid" = i.uid AND ${JOURNAL_PLAY}) AS "journalPlays"
         FROM "SessionItems" i JOIN "Songs" s ON s.uid = i.song_uid
        WHERE i.minutes IS NULL
        ORDER BY lower(s.artist), lower(s.title), i.uid`),

    setEntryMinutes: async (uid, minutes) => (await select(
      `UPDATE "SessionItems" SET minutes = :minutes, "updatedAt" = now()
        WHERE uid = :uid AND minutes IS NULL RETURNING uid`, { uid, minutes })).length === 1,

    fillCopy: async uid => (await select(
      `UPDATE "Songs" s SET duration_seconds = c.duration_seconds, "updatedAt" = now()
         FROM "CatalogSongs" c
        WHERE c.uid = s.source_catalog_uid AND s.uid = :uid
          AND s.duration_seconds IS NULL AND c.duration_seconds IS NOT NULL
        RETURNING s.uid`, { uid })).length === 1,
  };
}

// --- Deezer --------------------------------------------------------------------

async function fetchDeezerTrack(id) {
  const response = await fetch(`https://api.deezer.com/track/${encodeURIComponent(id)}`);
  if (!response.ok) return { error: { message: `HTTP ${response.status}` } };
  return response.json();
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// --- Report --------------------------------------------------------------------

const mmss = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function formatReport(phase, report, { apply, log = console.log } = {}) {
  for (const row of report.rows) {
    const name = [row.artist, row.title].filter(Boolean).join(' — ');
    if (row.status === 'skipped') { log(`  ✗ ${name}  →  ignoré : ${row.reason}`); continue; }
    if (phase === 'catalog') {
      // Flag a Deezer track whose name differs from the entry's: the one line to read twice.
      const differs = fold(row.deezer) !== fold(name) ? '   ⚠️ nom différent sur Deezer' : '';
      const copies = row.copies ? `  + ${row.copies} copie${row.copies > 1 ? 's' : ''}${row.banners ? ` (${row.banners} avec bannière)` : ''}` : '';
      log(`  ✓ ${name}  →  ${mmss(row.seconds)}  (Deezer ${row.trackId} : ${row.deezer})${copies}${differs}`);
    } else if (phase === 'copies') {
      log(`  ✓ ${name}  →  ${mmss(row.seconds)}`);
    } else {
      log(`  ✓ ${name}  →  ${row.minutes} min  (${row.plays} écoute${row.plays > 1 ? 's' : ''})`);
    }
  }
  log('');
  const filled = apply ? `rempli${report.filled > 1 ? 's' : ''}` : 'à remplir';
  log(`${report.filled} ${filled}, ${report.skipped} ignoré${report.skipped > 1 ? 's' : ''}` +
    (report.copies !== undefined ? ` — ${report.copies} copie${report.copies > 1 ? 's' : ''} de songlist remplie${report.copies > 1 ? 's' : ''} avec, dont ${report.banners} avec bannière` : ''));
  const reasons = report.rows.filter(r => r.status === 'skipped').reduce((acc, r) => {
    acc[r.reason] = (acc[r.reason] || 0) + 1; return acc;
  }, {});
  for (const [reason, count] of Object.entries(reasons)) log(`  ${count} × ${reason}`);
  if (!apply) log('\nDry-run : rien n’a été écrit. Relancer avec --apply pour écrire.');
}

// --- Entry point ---------------------------------------------------------------

async function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const db = require('../models'); // required here so the unit tests never touch the DB layer
  const cfg = (db.sequelize && db.sequelize.config) || {};
  const host = cfg.host || '';
  const target = `${host || '?'}:${cfg.port || '?'}/${cfg.database || '?'}`;
  console.log(`Base  : ${target}${isLocalHost(host) ? '  (locale)' : '  ⚠️ DISTANTE'}`);
  console.log(`Phase : ${opts.phase}`);
  console.log(`Mode  : ${opts.apply ? '--apply (ÉCRITURE)' : 'dry-run (aucune écriture)'}\n`);

  try {
    const refusal = writeRefusal(host, opts, target);
    if (refusal) {
      console.error(refusal);
      process.exitCode = 1;
      return;
    }
    const store = sqlStore(db.sequelize);
    const run = {
      catalog: () => runCatalogPhase({ store, fetchTrack: fetchDeezerTrack, apply: opts.apply, pause: () => sleep(150) }),
      copies: () => runCopiesPhase({ store, apply: opts.apply }),
      sessions: () => runSessionsPhase({ store, apply: opts.apply }),
    }[opts.phase];
    formatReport(opts.phase, await run(), { apply: opts.apply });
  } catch (error) {
    console.error(`Échec : ${(error && error.message) || error}`);
    process.exitCode = 1;
  } finally {
    await Promise.resolve(db.sequelize.close()).catch(() => {});
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, writeRefusal, deezerLink, runCatalogPhase, runCopiesPhase, runSessionsPhase, formatReport, sqlStore };

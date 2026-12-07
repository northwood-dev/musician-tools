'use strict';

// #259 — the collect step of the Catalog fill: READ-ONLY. For each published Catalog entry with
// an empty field the fill covers, it asks the sources and writes a proposals file:
//
//   [{ uid, artist, title, answers: { deezer, songBpm }, fields: { <field>: <decision> } }]
//
// where each decision comes from utils/catalogFill (fill / review / empty). northwood reviews
// the "review" items (their answer becomes { outcome: 'fill', value, source: 'northwood' }),
// then scripts/fill-catalog-fields.js writes the file.
//
//   cd backend
//   NODE_ENV=production node scripts/collect-catalog-fill.js <out.json>
//
// Sources: the Deezer public API through the entry's OWN official Deezer link (never a title
// search) — track album and album genres; the SongBPM lookup behind Auto-fill (time signature,
// album via SongBPM / Genius). Calls are spaced (Deezer allows 50 requests per 5 s).

const fs = require('fs');
const { decideEntry } = require('../utils/catalogFill');
const { deezerLink } = require('./fill-durations');

const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function deezerJson(path) {
  const response = await fetch(`https://api.deezer.com/${path}`, { headers: { 'Accept-Language': 'en' } });
  if (!response.ok) throw new Error(`Deezer ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(`Deezer : ${body.error.message || body.error.type}`);
  return body;
}

// The entry's Deezer track: its album title, the album's genres and the track bpm.
async function deezerAnswer(entry) {
  const link = deezerLink(entry.streamingLinks);
  if (!link || !link.trackId) return null;
  const track = await deezerJson(`track/${link.trackId}`);
  await pause(150);
  const album = track.album?.id ? await deezerJson(`album/${track.album.id}`) : null;
  await pause(150);
  return {
    trackId: link.trackId,
    album: track.album?.title ?? null,
    recordType: album?.record_type ?? null,
    genres: (album?.genres?.data ?? []).map(g => g.name),
    bpm: track.bpm || null,
  };
}

async function songBpmAnswer(entry, lookup) {
  const r = await lookup({ title: entry.title, artist: entry.artist });
  if (!r || r.source === 'none') return null;
  return { bpm: r.bpm, key: r.key, mode: r.mode, timeSignature: r.timeSignature, album: r.album, durationSeconds: r.durationSeconds };
}

async function collect({ entries, lookup, log = console.log }) {
  const proposals = [];
  for (const entry of entries) {
    if (!Object.keys(decideEntry(entry, {})).length) continue; // nothing empty that we fill
    const answers = {};
    try { answers.deezer = await deezerAnswer(entry); } catch (e) { answers.deezer = null; answers.deezerError = e.message; }
    try { answers.songBpm = await songBpmAnswer(entry, lookup); } catch (e) { answers.songBpm = null; answers.songBpmError = e.message; }
    const fields = decideEntry(entry, answers);
    proposals.push({ uid: entry.uid, artist: entry.artist, title: entry.title, answers, fields });
    log(`  ${entry.artist} — ${entry.title}: ${Object.entries(fields).map(([f, d]) => `${f}=${d.outcome === 'fill' ? JSON.stringify(d.value) : d.outcome}`).join(', ')}`);
  }
  return proposals;
}

async function main([out]) {
  if (!out) { console.error('Donner le fichier de sortie.'); process.exitCode = 1; return; }
  const db = require('../models');
  const { Op } = require('sequelize');
  // The lookup logs every step on the console: keep the report readable.
  const quiet = console.log;
  const { fetchSongMetadata } = require('../services/songMetadataService');
  const lookup = async (q) => { console.log = () => {}; try { return await fetchSongMetadata(q); } finally { console.log = quiet; } };
  try {
    console.log(`Base : ${db.sequelize.config.host}/${db.sequelize.config.database} (lecture seule)\n`);
    const entries = await db.CatalogSong.findAll({
      where: { publishedAt: { [Op.ne]: null } }, order: [['artist', 'ASC'], ['title', 'ASC'], ['uid', 'ASC']],
    });
    const proposals = await collect({ entries: entries.map(e => e.get({ plain: true })), lookup });
    fs.writeFileSync(out, `${JSON.stringify(proposals, null, 2)}\n`);
    console.log(`\n${proposals.length} fiches avec des propositions → ${out}`);
  } catch (error) {
    console.error(`Échec : ${(error && error.message) || error}`);
    process.exitCode = 1;
  } finally {
    await Promise.resolve(db.sequelize.close()).catch(() => {});
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { collect };

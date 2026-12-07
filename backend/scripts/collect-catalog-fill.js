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
// album via SongBPM / Genius); Hooktheory for the key and mode (#263), next to Claude's own
// proposals read from a file. Calls are spaced (Deezer allows 50 requests per 5 s).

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

// #263 — Hooktheory (TheoryTab): the page gives a key per section ("Verse Key", "Chorus Key"…);
// the song's key is the one most sections are in (Beat It: a G major intro, everything else in
// D# minor). A tie gives nothing. Not on Hooktheory (404) gives nothing.
const HOOK_MODES = { major: 'Major', minor: 'Minor', dorian: 'Dorian', phrygian: 'Phrygian', lydian: 'Lydian', mixolydian: 'Mixolydian', aeolian: 'Aeolian', locrian: 'Locrian' };
const hookSlug = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/['’]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const hookKey = (slug) => slug.replace(/^([a-g])-sharp$/, (_, n) => `${n.toUpperCase()}#`).replace(/^([a-g])-flat$/, (_, n) => `${n.toUpperCase()}b`).replace(/^[a-g]$/, n => n.toUpperCase());

async function hooktheoryAnswer(entry) {
  const url = `https://www.hooktheory.com/theorytab/view/${hookSlug(entry.artist)}/${hookSlug(entry.title)}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36' } });
  await pause(1000);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Hooktheory ${response.status}`);
  const html = await response.text();
  const counts = new Map();
  for (const m of html.matchAll(/<a href="\/cheat-sheet\/key\/([a-z-]+)\/([a-z]+)"/g)) {
    // The section's label sits in the tags just before the link: "Verse … Key".
    const before = html.slice(Math.max(0, m.index - 600), m.index).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    if (!/\b(Intro|Verse|Pre-Chorus|Chorus|Bridge|Instrumental|Solo|Outro|Interlude|Breakdown|Coda|Refrain)\b[^.]{0,40}\bKey\s*$/.test(before)) continue;
    const pair = `${m[1]}/${m[2]}`;
    counts.set(pair, (counts.get(pair) || 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) return { url, key: null, mode: null, sections: Object.fromEntries(counts) };
  const [keySlug, modeSlug] = ranked[0][0].split('/');
  return { url, key: hookKey(keySlug), mode: HOOK_MODES[modeSlug] ?? null, sections: Object.fromEntries(counts) };
}

async function songBpmAnswer(entry, lookup) {
  const r = await lookup({ title: entry.title, artist: entry.artist });
  if (!r || r.source === 'none') return null;
  return { bpm: r.bpm, key: r.key, mode: r.mode, timeSignature: r.timeSignature, album: r.album, durationSeconds: r.durationSeconds };
}

// The app's language list (#264), read from the front's option list so the two never drift.
function appLanguages() {
  const source = fs.readFileSync(require('path').join(__dirname, '../../src/utils/songFieldOptions.ts'), 'utf8');
  const block = /languageOptions = \[([\s\S]*?)\]/.exec(source);
  if (!block) throw new Error('languageOptions introuvable dans src/utils/songFieldOptions.ts');
  return [...block[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
}

async function collect({ entries, lookup, claude = {}, languages, log = console.log }) {
  const proposals = [];
  for (const entry of entries) {
    if (!Object.keys(decideEntry(entry, {}, { languages })).length) continue; // nothing empty that we fill
    const answers = {};
    try { answers.deezer = await deezerAnswer(entry); } catch (e) { answers.deezer = null; answers.deezerError = e.message; }
    try { answers.songBpm = await songBpmAnswer(entry, lookup); } catch (e) { answers.songBpm = null; answers.songBpmError = e.message; }
    answers.claude = claude[entry.uid]?.claude ?? null;
    if ('key' in decideEntry(entry, {}) || 'mode' in decideEntry(entry, {})) {
      try { answers.hooktheory = await hooktheoryAnswer(entry); } catch (e) { answers.hooktheory = null; answers.hooktheoryError = e.message; }
    }
    const fields = decideEntry(entry, answers, { languages });
    proposals.push({ uid: entry.uid, artist: entry.artist, title: entry.title, answers, fields });
    log(`  ${entry.artist} — ${entry.title}: ${Object.entries(fields).map(([f, d]) => `${f}=${d.outcome === 'fill' ? JSON.stringify(d.value) : d.outcome}`).join(', ')}`);
  }
  return proposals;
}

// Usage: collect-catalog-fill.js <out.json> [claude.json]  (Claude's proposals by entry uid:
// { uid: { claude: { key, mode, language, note } } } — key/mode written BEFORE looking at Hooktheory)
async function main([out, claudeFile]) {
  if (!out) { console.error('Donner le fichier de sortie.'); process.exitCode = 1; return; }
  const claude = claudeFile ? JSON.parse(fs.readFileSync(claudeFile, 'utf8')) : {};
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
    const proposals = await collect({ entries: entries.map(e => e.get({ plain: true })), lookup, claude, languages: appLanguages() });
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

module.exports = { collect, hooktheoryAnswer };

'use strict';

// #259 — the decision rule of the Catalog fill. From a Catalog entry's current values and what
// the sources answered, each EMPTY field gets one outcome:
//   { outcome: 'fill', value, source }       written by the apply step
//   { outcome: 'review', candidates }         northwood decides, the answer goes back in the file
//   { outcome: 'empty', reason }              left for curators
// A field the entry already has is never proposed. Pure: no network, no database.

const { COMPARED_FIELDS, canonical } = require('./catalogDifferences');

const KIND = Object.fromEntries(COMPARED_FIELDS.map(({ field, kind }) => [field, kind]));
const isEmpty = (entry, field) => canonical(KIND[field], entry[field]) == null;

function decideTimeSignature(answers) {
  const value = answers.songBpm?.timeSignature;
  return value ? { outcome: 'fill', value, source: 'songbpm' } : { outcome: 'empty', reason: 'SongBPM has none' };
}

// An album title that looks like a compilation, a live or a best-of: not the release the
// reference recording comes from (GLOSSARY). Even when both sources say so, northwood decides.
const COMPILATION = /\b(best of|greatest hits|hits|singles|live|anthology|collection|essentials?)\b/i;
// A reissue's edition suffix: "Machine Head (Remastered)" is "Machine Head".
const EDITION = /\s*[([][^)\]]*\b(remaster(ed)?|deluxe|edition|anniversary|expanded|version)\b[^)\]]*[)\]]\s*$/i;
const cleanAlbum = (album) => (typeof album === 'string' ? album.replace(EDITION, '').trim() || null : null);
const albumKey = (album) => album.toLowerCase().replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ');

// Written alone only when Deezer (the entry's own track) and SongBPM / Genius agree: either
// alone was wrong on real entries (a compilation behind the Deezer link, a mixtape on Genius).
function decideAlbum(answers) {
  // A single is not an album (Deezer says so: record_type); a compilation it calls an album.
  const deezer = answers.deezer?.recordType === 'single' ? null : cleanAlbum(answers.deezer?.album);
  const songBpm = cleanAlbum(answers.songBpm?.album);
  if (deezer && songBpm && albumKey(deezer) === albumKey(songBpm) && !COMPILATION.test(deezer)) {
    return { outcome: 'fill', value: deezer, source: 'deezer+songbpm' };
  }
  const candidates = [
    ...(deezer ? [{ value: deezer, source: 'deezer' }] : []),
    ...(songBpm && (!deezer || albumKey(deezer) !== albumKey(songBpm)) ? [{ value: songBpm, source: 'songbpm' }] : []),
  ];
  return candidates.length ? { outcome: 'review', candidates } : { outcome: 'empty', reason: 'no source has an album' };
}

// Deezer's genres (its /genre list, in English) → ours. Approved by northwood (#261). A Deezer
// genre that isn't here (Dance, French Chanson, Kids, Audiobooks…) maps to nothing.
const DEEZER_GENRES = {
  'Pop': ['Pop'],
  'Rap/Hip Hop': ['Rap'],
  'Rock': ['Rock'],
  'R&B': ['R&B / Soul'],
  'Alternative': ['Alternative'],
  'Electro': ['Electronic'],
  'Folk': ['Folk'],
  'Reggae': ['Reggae'],
  'Jazz': ['Jazz'],
  'Country': ['Country'],
  'Classical': ['Classical'],
  'Films/Games': ['Soundtrack'],
  'Metal': ['Metal'],
  // Sub-genres an album can carry, outside the /genre list.
  'Hard Rock': ['Hard Rock'],
  'Disco': ['Disco'],
  'Soul & Funk': ['R&B / Soul', 'Funk'],
  'Blues': ['Blues'],
  'Latin Music': ['Latin'],
  'African Music': ['World'],
  'Arabic Music': ['World'],
  'Asian Music': ['World'],
  'Brazilian Music': ['World'],
  'Indian Music': ['World'],
};

// Always reviewed: Deezer's genre is the album's, and coarse (Gorillaz → Rap).
function decideGenre(answers) {
  const mapped = [...new Set((answers.deezer?.genres ?? []).flatMap(g => DEEZER_GENRES[g] ?? []))];
  return mapped.length
    ? { outcome: 'review', candidates: [{ value: mapped, source: 'deezer' }] }
    : { outcome: 'empty', reason: 'no Deezer genre maps to our list' };
}

// #262 — BPM: SongBPM and the Deezer track bpm, each sometimes halved or doubled (Crazy
// Little Thing Called Love 77 on SongBPM, Back in Black 190.5 on Deezer). Deezer says 0 when it
// doesn't know. Written alone only when they agree, directly or at ×2 with one side outside a
// plausible tempo range; anything else is northwood's call.
const PLAUSIBLE_BPM = [60, 180];
// Within 2 BPM or 3 %: a doubled 94 is 188, Deezer says 190.5.
const close = (a, b) => Math.abs(a - b) <= Math.max(2, 0.03 * Math.max(a, b));
const plausible = (v) => v >= PLAUSIBLE_BPM[0] && v <= PLAUSIBLE_BPM[1];
const bpmOf = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : null);

function decideBpm(answers) {
  const songBpm = bpmOf(answers.songBpm?.bpm);
  const deezer = bpmOf(answers.deezer?.bpm);
  const candidates = [
    ...(songBpm ? [{ value: songBpm, source: 'songbpm' }] : []),
    ...(deezer ? [{ value: deezer, source: 'deezer' }] : []),
  ];
  if (!candidates.length) return { outcome: 'empty', reason: 'no source has a BPM' };
  if (songBpm && deezer) {
    if (close(songBpm, deezer)) return { outcome: 'fill', value: songBpm, source: 'songbpm+deezer' };
    const [low, high] = [Math.min(songBpm, deezer), Math.max(songBpm, deezer)];
    if (close(low * 2, high) && plausible(low) !== plausible(high)) {
      return { outcome: 'fill', value: plausible(low) ? low : high, source: 'songbpm+deezer' };
    }
  }
  return { outcome: 'review', candidates };
}

// #263 — key and mode: Claude's proposal and Hooktheory (TheoryTab), never SongBPM (wrong on
// every key checked). Written only when both agree; a key always comes with its mode, so an
// entry holding one of them gets the other only if both sources agree with what it holds.
const OUR_SPELLING = { 'D#': 'Eb', 'G#': 'Ab', 'A#': 'Bb' };
const PITCH = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const sameKey = (a, b) => a != null && b != null && PITCH[a] === PITCH[b];
const ourKey = (key) => OUR_SPELLING[key] ?? key;
const pairOf = (answer) => (answer && PITCH[answer.key] != null && answer.mode ? { key: ourKey(answer.key), mode: answer.mode } : null);

function decideKeyAndMode(entry, answers) {
  const claude = pairOf(answers.claude);
  const hook = pairOf(answers.hooktheory);
  const hookSource = `hooktheory ${answers.hooktheory?.url ?? ''}`.trim();
  const has = { key: !isEmpty(entry, 'key'), mode: !isEmpty(entry, 'mode') };
  const missing = ['key', 'mode'].filter(f => !has[f]);
  const all = (decision) => Object.fromEntries(missing.map(f => [f, decision]));

  if (!claude && !hook) return all({ outcome: 'empty', reason: 'no source has a key' });
  if (claude && hook && sameKey(claude.key, hook.key) && claude.mode === hook.mode) {
    const agreed = `${hook.key} ${hook.mode}`;
    if (has.key && !sameKey(entry.key, hook.key)) return all({ outcome: 'empty', reason: `the entry’s key ${entry.key} differs from both sources (${agreed})` });
    if (has.mode && entry.mode !== hook.mode) return all({ outcome: 'empty', reason: `the entry’s mode ${entry.mode} differs from both sources (${agreed})` });
    const source = `claude+${hookSource}`;
    return Object.fromEntries(missing.map(f => [f, { outcome: 'fill', value: hook[f], source }]));
  }
  // Each candidate shows its partner: a key comes with its mode.
  const candidate = (pair, field, source) => {
    const other = field === 'key' ? 'mode' : 'key';
    return { value: pair[field], [other]: pair[other], source };
  };
  const candidates = (field) => [
    ...(claude ? [candidate(claude, field, 'claude')] : []),
    ...(hook ? [candidate(hook, field, hookSource)] : []),
  ];
  return Object.fromEntries(missing.map(f => [f, { outcome: 'review', candidates: candidates(f) }]));
}

// #264 — language: no API gives it; Claude proposes, northwood approves the whole list, so a
// proposal is always "review". Values must be in the app's language list (`languages`, read
// from the front's option list by the collect step). Instrumentals have none.
function decideLanguage(answers, languages) {
  const proposal = answers.claude;
  if (!proposal?.language?.length) return { outcome: 'empty', reason: proposal?.note || 'no proposal' };
  const unknown = languages ? proposal.language.filter(l => !languages.includes(l)) : [];
  if (unknown.length) return { outcome: 'empty', reason: `not in the language list: ${unknown.join(', ')}` };
  return { outcome: 'review', candidates: [{ value: proposal.language, source: 'claude' }] };
}

function decideEntry(entry, answers = {}, { languages } = {}) {
  const decision = {};
  if (isEmpty(entry, 'timeSignature')) decision.timeSignature = decideTimeSignature(answers);
  if (isEmpty(entry, 'album')) decision.album = decideAlbum(answers);
  if (isEmpty(entry, 'genre')) decision.genre = decideGenre(answers);
  if (isEmpty(entry, 'bpm')) decision.bpm = decideBpm(answers);
  if (isEmpty(entry, 'language')) decision.language = decideLanguage(answers, languages);
  if (isEmpty(entry, 'key') || isEmpty(entry, 'mode')) Object.assign(decision, decideKeyAndMode(entry, answers));
  return decision;
}

// What the apply step writes into an entry as it is NOW (re-read inside the write's
// transaction): blank text becomes empty, and each fill goes only into a field still empty.
const TEXT_FIELDS = COMPARED_FIELDS.filter(f => f.kind === 'text').map(f => f.field);

// #265 — named corrections { field: { from, to } }, approved by northwood one by one: the only
// way a set value is ever overwritten, and only while the entry still holds the approved `from`.
const sameAs = (field, a, b) => (KIND[field]
  ? JSON.stringify(canonical(KIND[field], a)) === JSON.stringify(canonical(KIND[field], b))
  : String(a ?? '').trim() === String(b ?? '').trim());

function entryUpdates(entry, fills = {}, corrections = {}) {
  const updates = {};
  for (const field of TEXT_FIELDS) {
    if (entry[field] != null && String(entry[field]).trim() === '') updates[field] = null;
  }
  for (const [field, value] of Object.entries(fills)) {
    if (isEmpty(entry, field)) updates[field] = structuredClone(value);
  }
  // A key always comes with its mode (#263): a filled key or mode whose partner stays empty is dropped.
  const partner = { key: 'mode', mode: 'key' };
  for (const field of ['key', 'mode'].filter(f => f in fills && f in updates)) {
    if (!(partner[field] in updates) && isEmpty(entry, partner[field])) delete updates[field];
  }
  for (const [field, { from, to }] of Object.entries(corrections ?? {})) {
    if (sameAs(field, entry[field], from)) updates[field] = structuredClone(to);
  }
  return updates;
}

// Complete: every field a musician needs is there (pitch standard always is).
const COMPLETE_FIELDS = ['key', 'mode', 'bpm', 'timeSignature', 'durationSeconds', 'language', 'genre', 'album'];
const isComplete = (entry) => COMPLETE_FIELDS.every(f => !isEmpty(entry, f))
  && Array.isArray(entry.streamingLinks) && entry.streamingLinks.length > 0;

module.exports = { decideEntry, entryUpdates, isComplete, isEmpty };

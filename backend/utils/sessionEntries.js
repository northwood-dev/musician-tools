'use strict';

// The rules for a practice session's entries (#396), in one place for the two
// paths that receive them from the client: logging a session and editing one.
// Mark as Played builds its entry on the server and doesn't come through here.
//
// Pure: no database access. Whether a song or topic exists and belongs to the
// musician is checked by the caller, once it has these entries' references.

const { UUID_PATTERN } = require('./uuid');

const MAX_ENTRIES = 50;
const MAX_ENTRY_MINUTES = 1440; // a whole day

const MUST_REFERENCE = 'Each item must reference a song or a topic';
const INVALID_REFERENCE = 'Invalid entry reference';

// Reads the entries a client sent: the list (an array of at most 50), then each
// entry in turn. Returns { error } (the message for a 400, the first fault met)
// or { entries }, each { songUid, topicUid, minutes, existing }.
//
// Editing passes the session's existingEntries: an entry sent with the uid of
// one of them keeps it (`existing`), and may then come without a reference (its
// song or topic was deleted; it keeps its snapshot). Logging a session passes
// nothing: an entry's uid is then ignored and `existing` is null.
function readEntries(items, { existingEntries } = {}) {
  if (!Array.isArray(items)) return { error: 'Items must be an array' };
  if (items.length > MAX_ENTRIES) return { error: 'Too many items' };

  const existingByUid = existingEntries ? new Map(existingEntries.map(entry => [entry.uid, entry])) : null;
  const keptUids = new Set();
  const entries = [];
  for (const item of items) {
    const entry = readEntry(item, existingByUid, keptUids);
    if (entry.error) return entry;
    entries.push(entry);
  }
  return { entries };
}

// One entry, its rules in this order (the first fault answers): an object; a
// song or a topic, never both; when editing, the uid of an entry it keeps; a
// reference, unless it keeps one; a well-formed reference; whole minutes from 1
// to 1440, or none.
//
// An entry note (a tab still on the old version, #394) is dropped, never refused.
function readEntry(item, existingByUid, keptUids) {
  if (!item || typeof item !== 'object') return { error: MUST_REFERENCE };
  const { uid, songUid, topicUid, minutes } = item;
  const hasSong = songUid !== undefined && songUid !== null;
  const hasTopic = topicUid !== undefined && topicUid !== null;
  if (hasSong && hasTopic) return { error: `${MUST_REFERENCE}, not both` };

  let existing = null;
  if (existingByUid && uid !== undefined && uid !== null) {
    if (typeof uid !== 'string' || !UUID_PATTERN.test(uid) || !existingByUid.has(uid)) {
      return { error: INVALID_REFERENCE };
    }
    // The same entry twice would silently collapse into one (last write wins)
    // and leave a position hole
    if (keptUids.has(uid)) return { error: 'Duplicate entry reference' };
    keptUids.add(uid);
    existing = existingByUid.get(uid);
  }

  if (!hasSong && !hasTopic && !existing) return { error: MUST_REFERENCE };

  if (hasSong || hasTopic) {
    const refUid = hasSong ? songUid : topicUid;
    if (typeof refUid !== 'string' || !UUID_PATTERN.test(refUid)) return { error: INVALID_REFERENCE };
  }

  if (minutes !== undefined && minutes !== null) {
    if (typeof minutes !== 'number' || !Number.isInteger(minutes)
      || minutes < 1 || minutes > MAX_ENTRY_MINUTES) {
      return { error: 'Entry minutes must be a whole number of minutes between 1 and 1440' };
    }
  }

  return {
    songUid: hasSong ? songUid : null,
    topicUid: hasTopic ? topicUid : null,
    minutes: minutes ?? null,
    existing,
  };
}

module.exports = { INVALID_REFERENCE, readEntries };

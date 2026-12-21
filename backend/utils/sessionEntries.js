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

// The list itself: an array of at most 50 entries. Returns the message to send
// with a 400, or null.
function checkEntryList(items) {
  if (!Array.isArray(items)) return 'Items must be an array';
  if (items.length > MAX_ENTRIES) return 'Too many items';
  return null;
}

// One entry: a song or a topic (never both), a well-formed reference, whole
// minutes from 1 to 1440 or none. Returns { error } (the message for a 400) or
// { songUid, topicUid, minutes, kept }.
//
// Editing passes keep(uid): an entry sent with the uid of one already in the
// session keeps it, and may then come without a reference (its song or topic
// was deleted; it keeps its snapshot). keep returns { error } or { kept }, and
// runs after the "not both" check and before the others, as editing always did.
// Logging a session passes nothing: an entry's uid is then ignored.
//
// An entry note (a tab still on the old version, #394) is dropped, never refused.
function readEntry(item, { keep } = {}) {
  if (!item || typeof item !== 'object') return { error: MUST_REFERENCE };
  const { uid, songUid, topicUid, minutes } = item;
  const hasSong = songUid !== undefined && songUid !== null;
  const hasTopic = topicUid !== undefined && topicUid !== null;
  if (hasSong && hasTopic) return { error: `${MUST_REFERENCE}, not both` };

  let kept = null;
  if (keep && uid !== undefined && uid !== null) {
    const result = keep(uid);
    if (result.error) return result;
    kept = result.kept;
  }

  if (!hasSong && !hasTopic && !kept) return { error: MUST_REFERENCE };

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
    kept,
  };
}

module.exports = { INVALID_REFERENCE, checkEntryList, readEntry };

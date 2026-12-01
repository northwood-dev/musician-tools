'use strict';

// #253: the one place for the rules between a Songlist copy and its Catalog entry. Pure: no
// database. Callers load the copy and its entry (by field name), call this, then persist.
//
// - updates: what the copy receives without asking. Each shared field the copy has empty and
//   the entry has filled (a list only when empty, never merged: that would mix two opinions);
//   and the entry's official links, which belong to the Catalog (marked since #110), mirrored —
//   the user's own links are kept, as Refresh keeps them. Empty means "unknown": a field the
//   user cleared is filled again.
// - conflict: a shared field with a value on BOTH sides that differs. Only that is worth the
//   "The Catalog has different values for this song." banner; an empty side just gets filled.
//
// Shared fields = the compared fields (catalogDifferences), album included (#254). Values are
// compared the way the Merge compares them: text trimmed, lists as sets.

const { COMPARED_FIELDS, canonical, sameValue } = require('./catalogDifferences');
const { refreshedLinks } = require('./streamingLinks');

// The official links as a comparable set: "label url", sorted.
const linkSet = (links) => (links ?? []).map(link => `${link.label} ${link.url}`).sort();
const officialOf = (copyLinks) => (copyLinks ?? []).filter(link => link.source === 'catalog');

function copySync(copy, entry) {
  const updates = {};
  let conflict = false;
  for (const { field, kind } of COMPARED_FIELDS) {
    const mine = canonical(kind, copy[field]);
    const theirs = canonical(kind, entry[field]);
    if (theirs == null) continue;
    if (mine == null) updates[field] = structuredClone(entry[field]);
    else if (!sameValue(mine, theirs)) conflict = true;
  }
  if (!sameValue(linkSet(officialOf(copy.streamingLinks)), linkSet(entry.streamingLinks))) {
    updates.streamingLinks = refreshedLinks(copy.streamingLinks, entry.streamingLinks);
  }
  return { updates, conflict };
}

module.exports = { copySync };

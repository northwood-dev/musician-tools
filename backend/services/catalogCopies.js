'use strict';

// #256: every write of a Catalog entry fills what its Songlist copies are missing — empty shared
// fields, its official links — in the caller's transaction, so the entry and its copies never
// disagree half-way: a copy that fails makes the whole write fail. The rules live in
// utils/catalogCopySync; this only loads and saves. `silent`: bookkeeping, not an edit of
// someone's song, so the copy's "last updated" doesn't move. The synced-at stamp is untouched:
// the banner reads real conflicts, which a fill never creates.

const { Song } = require('../models');
const { copySync } = require('../utils/catalogCopySync');

async function syncCopiesOf(entry, { transaction } = {}) {
  const copies = await Song.findAll({ where: { sourceCatalogUid: entry.uid }, transaction });
  let synced = 0;
  for (const copy of copies) {
    const { updates } = copySync(copy, entry);
    if (Object.keys(updates).length === 0) continue;
    await copy.update(updates, { transaction, silent: true });
    synced += 1;
  }
  return synced;
}

module.exports = { syncCopiesOf };

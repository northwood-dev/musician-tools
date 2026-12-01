'use strict';

// #257 — bring the existing Songlist copies up to date with their published Catalog entry, once:
// empty shared fields filled, official links mirrored, by the same rules as an entry write
// (utils/catalogCopySync, #256). A copy's own values and own links are never overwritten.
//
// MANUAL one-off script, never wired to the deploy. Dry-run by default:
//
//   cd backend
//   NODE_ENV=development node scripts/sync-catalog-copies.js            # dry-run
//   NODE_ENV=development node scripts/sync-catalog-copies.js --apply
//
// Writing is REFUSED unless the resolved database host is local, or --allow-remote is passed
// (the same guard as scripts/fill-durations.js, keyed on the host, not on NODE_ENV).
//
// The report gives the banners under the old rule (the entry changed since the copy's stamp)
// and under the new one (#255: changed AND a real conflict): what users saw, and what is left.

const { copySync } = require('../utils/catalogCopySync');
const { writeRefusal } = require('./fill-durations');

const KNOWN_FLAGS = ['--apply', '--allow-remote'];

function parseArgs(argv) {
  const unknown = argv.filter(a => !KNOWN_FLAGS.includes(a));
  if (unknown.length) throw new Error(`Argument non reconnu : ${unknown.join(' ')} — attendus : ${KNOWN_FLAGS.join(', ')}`);
  return { apply: argv.includes('--apply'), allowRemote: argv.includes('--allow-remote') };
}

const changedSince = (copy, entry) => copy.syncedAt == null || new Date(entry.updatedAt) > new Date(copy.syncedAt);

async function runCatchUp({ store, apply = false }) {
  const report = { rows: [], copies: 0, filled: 0, skipped: 0, fields: {}, links: 0, bannersBefore: 0, bannersAfter: 0 };
  for (const { copy, entry } of await store.copiesWithEntries()) {
    report.copies += 1;
    const { updates, conflict } = copySync(copy, entry);
    if (changedSince(copy, entry)) {
      report.bannersBefore += 1;
      if (conflict) report.bannersAfter += 1; // a fill never creates nor removes a conflict
    }
    const fields = Object.keys(updates).filter(f => f !== 'streamingLinks');
    const links = 'streamingLinks' in updates;
    if (!fields.length && !links) continue;
    const row = { artist: copy.artist, title: copy.title, fields, links };
    report.rows.push(row);
    try {
      if (apply && !(await store.applySync(copy.uid, updates))) {
        Object.assign(row, { status: 'skipped', reason: 'déjà à jour entre-temps' });
        report.skipped += 1;
        continue;
      }
    } catch (error) {
      Object.assign(row, { status: 'skipped', reason: `écriture refusée (${(error && error.message) || error})` });
      report.skipped += 1;
      continue;
    }
    row.status = 'filled';
    report.filled += 1;
    for (const f of fields) report.fields[f] = (report.fields[f] || 0) + 1;
    if (links) report.links += 1;
  }
  return report;
}

// --- The real store ------------------------------------------------------------
//
// Copies of a PUBLISHED entry only: a draft is invisible to users, its copies wait for its
// publish (which syncs them, #256). The write re-reads the copy and its entry in a transaction
// and recomputes: a value filled since the read is never overwritten.

function modelStore(db) {
  const { Song, CatalogSong, sequelize } = db;
  const { Op } = require('sequelize');
  return {
    async copiesWithEntries() {
      const copies = await Song.findAll({ where: { sourceCatalogUid: { [Op.ne]: null } }, order: [['artist', 'ASC'], ['title', 'ASC'], ['uid', 'ASC']] });
      const entries = await CatalogSong.findAll({ where: { uid: [...new Set(copies.map(c => c.sourceCatalogUid))], publishedAt: { [Op.ne]: null } } });
      const byUid = new Map(entries.map(e => [e.uid, e]));
      return copies.filter(c => byUid.has(c.sourceCatalogUid)).map(c => ({
        copy: Object.assign(c, { syncedAt: c.sourceCatalogSyncedAt }),
        entry: byUid.get(c.sourceCatalogUid),
      }));
    },
    applySync: (copyUid) => sequelize.transaction(async (transaction) => {
      const copy = await Song.findByPk(copyUid, { transaction, lock: transaction.LOCK.UPDATE });
      if (!copy || !copy.sourceCatalogUid) return false;
      const entry = await CatalogSong.findByPk(copy.sourceCatalogUid, { transaction });
      if (!entry || !entry.publishedAt) return false;
      const { updates } = copySync(copy, entry);
      if (!Object.keys(updates).length) return false;
      await copy.update(updates, { transaction, silent: true });
      return true;
    }),
  };
}

function formatReport(report, { apply, log = console.log } = {}) {
  for (const row of report.rows) {
    const what = [...row.fields, ...(row.links ? ['liens officiels'] : [])].join(', ');
    const name = [row.artist, row.title].filter(Boolean).join(' — ');
    log(row.status === 'skipped' ? `  ✗ ${name}  →  ignoré : ${row.reason}` : `  ✓ ${name}  →  ${what}`);
  }
  log('');
  log(`${report.copies} copies lues ; ${report.filled} ${apply ? 'mises à jour' : 'à mettre à jour'}, ${report.skipped} ignorées`);
  const fields = Object.entries(report.fields).map(([f, n]) => `${f} ${n}`).join(', ');
  log(`  champs remplis : ${fields || 'aucun'} ; liens officiels posés : ${report.links}`);
  log(`  bannières : ${report.bannersBefore} (ancienne règle) → ${report.bannersAfter} (vrais conflits, #255)`);
  if (!apply) log('\nDry-run : rien n’a été écrit. Relancer avec --apply pour écrire.');
}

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
  console.log(`Base  : ${target}`);
  console.log(`Mode  : ${opts.apply ? '--apply (ÉCRITURE)' : 'dry-run (aucune écriture)'}\n`);
  try {
    const refusal = writeRefusal(host, opts, target);
    if (refusal) {
      console.error(refusal);
      process.exitCode = 1;
      return;
    }
    formatReport(await runCatchUp({ store: modelStore(db), apply: opts.apply }), { apply: opts.apply });
  } catch (error) {
    console.error(`Échec : ${(error && error.message) || error}`);
    process.exitCode = 1;
  } finally {
    await Promise.resolve(db.sequelize.close()).catch(() => {});
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, runCatchUp, formatReport, modelStore };

'use strict';

// #259 — the apply step of the Catalog fill: writes the REVIEWED proposals file made by
// scripts/collect-catalog-fill.js. Only "fill" outcomes are written, only into fields still
// empty when the entry is re-read, and blank text ('') becomes empty, on every published entry.
// The only overwrites are the named corrections { field: { from, to } } a proposal may carry
// (#265), each approved by northwood, applied only while the entry still holds `from`.
// Each entry is written with its Songlist copies in one transaction (#256): the copies receive
// what they lack, never more.
//
// MANUAL one-off script, never wired to the deploy. Dry-run by default:
//
//   cd backend
//   NODE_ENV=development node scripts/fill-catalog-fields.js <proposals.json>            # dry-run
//   NODE_ENV=development node scripts/fill-catalog-fields.js <proposals.json> --apply
//
// Writing is REFUSED unless the resolved database host is local, or --allow-remote is passed
// (the same guard as scripts/fill-durations.js, keyed on the host, not on NODE_ENV).

const fs = require('fs');
const { entryUpdates, isComplete, isEmpty } = require('../utils/catalogFill');
const { writeRefusal } = require('./fill-durations');
const { appLanguages } = require('./collect-catalog-fill');

const KNOWN_FLAGS = ['--apply', '--allow-remote'];

function parseArgs(argv) {
  const flags = argv.filter(a => a.startsWith('--'));
  const unknown = flags.filter(a => !KNOWN_FLAGS.includes(a));
  if (unknown.length) throw new Error(`Argument non reconnu : ${unknown.join(' ')} — attendus : ${KNOWN_FLAGS.join(', ')}`);
  const files = argv.filter(a => !a.startsWith('--'));
  if (files.length !== 1) throw new Error('Donner le fichier de propositions relu (un seul).');
  return { file: files[0], apply: argv.includes('--apply'), allowRemote: argv.includes('--allow-remote') };
}

const fillsOf = (proposal) => Object.fromEntries(
  Object.entries(proposal?.fields ?? {}).filter(([, d]) => d.outcome === 'fill').map(([f, d]) => [f, d.value]),
);

// A language outside the app's list is refused here too (#264): the reviewed file is edited by hand.
function withoutUnknownLanguage(fills, languages) {
  if (!languages || !Array.isArray(fills.language) || fills.language.every(l => languages.includes(l))) return fills;
  const { language, ...rest } = fills;
  return rest;
}

// Per field: filled; kept (set since the proposals were made); refused (an unknown language, a key
// or mode whose partner stays empty); review and empty as decided by the collect step.
async function runApply({ store, proposals, apply = false, languages }) {
  const report = { rows: [], fields: {}, filled: 0, skipped: 0, corrected: 0, completeBefore: 0, completeAfter: 0 };
  const byUid = new Map(proposals.map(p => [p.uid, p]));
  const count = (field, outcome) => {
    report.fields[field] ??= { filled: 0, kept: 0, refused: 0, review: 0, empty: 0 };
    report.fields[field][outcome] += 1;
  };

  for (const read of await store.publishedEntries()) {
    // A model instance doesn't spread into its values: work on plain ones.
    const entry = typeof read.get === 'function' ? read.get({ plain: true }) : read;
    const proposal = byUid.get(entry.uid);
    const fills = withoutUnknownLanguage(fillsOf(proposal), languages);
    const corrections = proposal?.corrections ?? {};
    if (isComplete(entry)) report.completeBefore += 1;

    let updates = entryUpdates(entry, fills, corrections);
    const row = { uid: entry.uid, artist: entry.artist, title: entry.title, fields: Object.keys(updates) };
    if (row.fields.length) {
      report.rows.push(row);
      try {
        if (apply) updates = await store.writeEntry(entry.uid, fills, corrections);
        row.status = 'filled';
        report.filled += 1;
        report.corrected += Object.keys(corrections).filter(f => f in updates).length;
      } catch (error) {
        Object.assign(row, { status: 'skipped', reason: `écriture refusée (${(error && error.message) || error})` });
        report.skipped += 1;
        updates = {};
      }
    }

    for (const [field, decision] of Object.entries(proposal?.fields ?? {})) {
      if (decision.outcome !== 'fill') count(field, decision.outcome);
      else if (field in updates) count(field, 'filled');
      else if (row.status !== 'skipped') count(field, isEmpty(entry, field) ? 'refused' : 'kept');
    }
    if (isComplete({ ...entry, ...updates })) report.completeAfter += 1;
  }
  return report;
}

// --- The real store ------------------------------------------------------------
//
// Published entries only: a draft is invisible to users. The write re-reads the entry in a
// transaction, recomputes with entryUpdates (a value filled since the read is never
// overwritten), saves it and fills its copies (#256).

// Published entries only (a draft is invisible to users), in report order.
function publishedEntries({ CatalogSong }) {
  const { Op } = require('sequelize');
  return CatalogSong.findAll({
    where: { publishedAt: { [Op.ne]: null } }, order: [['artist', 'ASC'], ['title', 'ASC'], ['uid', 'ASC']],
  });
}

function modelStore(db) {
  const { CatalogSong, Song, sequelize } = db;
  const { syncCopiesOf } = require('../services/catalogCopies');
  const { bannerShown } = require('../utils/catalogCopySync');
  const { Op } = require('sequelize');
  return {
    publishedEntries: () => publishedEntries(db),
    writeEntry: (uid, fills, corrections) => sequelize.transaction(async (transaction) => {
      const entry = await CatalogSong.findByPk(uid, { transaction, lock: transaction.LOCK.UPDATE });
      if (!entry || !entry.publishedAt) return {};
      const updates = entryUpdates(entry, fills, corrections);
      if (!Object.keys(updates).length) return {};
      await entry.update(updates, { transaction }); // a duplicate artist + title is refused here (unique index)
      await syncCopiesOf(entry, { transaction });
      return updates;
    }),
    // The banners users see (#255 rule), for the report: before and after the run.
    async banners() {
      const copies = await Song.findAll({ where: { sourceCatalogUid: { [Op.ne]: null } } });
      const entries = new Map((await publishedEntries(db)).map(e => [e.uid, e]));
      return copies.filter(c => entries.has(c.sourceCatalogUid) && bannerShown(c, entries.get(c.sourceCatalogUid))).length;
    },
  };
}

function formatReport(report, { apply, banners, log = console.log } = {}) {
  for (const row of report.rows) {
    const name = [row.artist, row.title].filter(Boolean).join(' — ');
    log(row.status === 'skipped' ? `  ✗ ${name} [${row.uid}]  →  ignoré : ${row.reason}` : `  ✓ ${name} [${row.uid}]  →  ${row.fields.join(', ')}`);
  }
  log('');
  log(`${report.filled} fiches ${apply ? 'écrites' : 'à écrire'}, ${report.skipped} ignorées, ${report.corrected} corrections nommées`);
  for (const [field, c] of Object.entries(report.fields)) {
    log(`  ${field.padEnd(14)} remplis ${c.filled}, déjà remplis ${c.kept}, refusés ${c.refused}, à trancher ${c.review}, laissés vides ${c.empty}`);
  }
  log(`  fiches complètes : ${report.completeBefore} → ${report.completeAfter}`);
  if (banners) log(`  bannières : ${banners.before} → ${banners.after}`);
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
    const proposals = JSON.parse(fs.readFileSync(opts.file, 'utf8'));
    const store = modelStore(db);
    const before = await store.banners();
    const report = await runApply({ store, proposals, apply: opts.apply, languages: appLanguages() });
    const after = opts.apply ? await store.banners() : before;
    formatReport(report, { apply: opts.apply, banners: { before, after } });
  } catch (error) {
    console.error(`Échec : ${(error && error.message) || error}`);
    process.exitCode = 1;
  } finally {
    await Promise.resolve(db.sequelize.close()).catch(() => {});
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, runApply, formatReport, modelStore, publishedEntries };

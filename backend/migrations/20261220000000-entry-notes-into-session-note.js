'use strict';

// #394 / #348: a practice session has one note, its own. Each entry used to have a note too
// (the "e.g. 30 BPM" field); it is gone. Before the column is dropped, every non-empty entry
// note is copied into its session's note, so nothing written is lost:
//   <existing session note>
//   Artist — Title: <entry note>      (a song entry, artist before title as the History shows it)
//   Topic name: <entry note>          (a topic entry)
//   <snapshot label>: <entry note>    (an entry whose song or topic was deleted)
// one line per note, in entry order. On 2026-12-19 production held 0 entry notes out of 141
// entries: the copy is a safety net for notes written before the deploy.
//
// Raw SQL: a migration must not import app code, which can change after it. updatedAt is left
// alone, nothing the musician did changed. The per-entry split is lost (the text is kept in the
// session note), so no down. Idempotent: a re-run finds no column and does nothing.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const columns = await queryInterface.describeTable('SessionItems', { transaction });
      if (!columns.note) return;

      await queryInterface.sequelize.query(`
        UPDATE "PracticeSessions" AS ps
           -- The session's own note is kept as written; the moved lines go after it
           SET note = CASE WHEN NULLIF(btrim(ps.note), '') IS NULL THEN moved.lines
                           ELSE ps.note || E'\\n' || moved.lines END
          FROM (
            SELECT si.session_uid,
                   string_agg(
                     CASE
                       WHEN s.uid IS NOT NULL AND NULLIF(btrim(s.artist), '') IS NOT NULL
                         THEN btrim(s.artist) || ' — ' || s.title
                       WHEN s.uid IS NOT NULL THEN s.title
                       WHEN t.uid IS NOT NULL THEN t.name
                       ELSE si.label
                     END || ': ' || btrim(si.note),
                     E'\\n' ORDER BY si.position, si."createdAt"
                   ) AS lines
              FROM "SessionItems" AS si
              LEFT JOIN "Songs" AS s ON s.uid = si.song_uid
              LEFT JOIN "Topics" AS t ON t.uid = si.topic_uid
             WHERE NULLIF(btrim(si.note), '') IS NOT NULL
             GROUP BY si.session_uid
          ) AS moved
         WHERE ps.uid = moved.session_uid;
      `, { transaction });

      await queryInterface.removeColumn('SessionItems', 'note', { transaction });
    });
  },

  async down() {
    // no-op — which entry each note belonged to is not kept (the text stays in the session note)
  },
};

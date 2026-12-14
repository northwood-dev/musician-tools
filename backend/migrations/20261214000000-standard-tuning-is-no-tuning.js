'use strict';

// #306 / #331: "no tuning set" IS standard tuning. The song form used to offer both "Standard
// tuning" (nothing stored) and an explicit "EADGBE (Standard)", so a standard song could be
// stored two ways and the Songlist's tuning filter missed one of them. The explicit standard
// is removed from each instrument's tuning, and the Other instrument loses its tuning (it has
// no Tuning field any more). The song controller now folds these on every write.
//
// The standards are written out here on purpose: a migration must not import app code, which
// can change after it (backend/constants/standardTunings.js holds the live list).
// Raw UPDATE: updatedAt is left alone, nothing the musician did changed. Meaning is kept
// (standard stays standard), but which songs stored it explicitly is lost, so no down.
// Idempotent: a re-run finds nothing to remove. Catalog songs hold no tuning.
const STANDARDS = { Guitar: 'EADGBE', Bass: 'EADG', Ukulele: 'GCEA', Violin: 'GDAE' };

module.exports = {
  async up(queryInterface) {
    for (const [instrument, standard] of Object.entries(STANDARDS)) {
      await queryInterface.sequelize.query(
        `UPDATE "Songs" SET "instrumentTuning" = "instrumentTuning" - :instrument
          WHERE jsonb_typeof("instrumentTuning") = 'object' AND "instrumentTuning"->>:instrument = :standard;`,
        { replacements: { instrument, standard } }
      );
    }
    await queryInterface.sequelize.query(
      `UPDATE "Songs" SET "instrumentTuning" = "instrumentTuning" - 'Other'
        WHERE jsonb_typeof("instrumentTuning") = 'object' AND "instrumentTuning" ? 'Other';`
    );
  },

  async down() {
    // no-op — which songs stored their standard explicitly is not recorded anywhere
  },
};

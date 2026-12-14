// #306: each instrument's standard tuning. "No tuning set" IS standard tuning, so the standard
// is never stored: the song controller folds an explicit one to no tuning. Mirrors
// instrumentStandardTunings on the front end (src/constants/instrumentTypes.ts), guarded by a
// drift test.
const STANDARD_TUNINGS = {
  Guitar: 'EADGBE',
  Bass: 'EADG',
  Ukulele: 'GCEA',
  Violin: 'GDAE',
};

module.exports = { STANDARD_TUNINGS };

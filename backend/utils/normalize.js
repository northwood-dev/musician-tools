// Shared input normalizers for the Song and Catalog write paths (story 19.8).
// Style: REJECT-TO-NULL (like the former inline normalizeDurationSeconds) — an
// invalid / out-of-range value becomes null (the field simply isn't stored), never
// a clamp (which would record a wrong-but-plausible value) and never a 500 on the
// INTEGER columns. `undefined` is passed through so a partial PUT leaves the field
// untouched.

const { STANDARD_TUNINGS } = require('../constants/standardTunings');

// Coerce to an integer within [min, max], else null. undefined -> undefined (absent).
const normalizeInt = (value, { min, max }) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  // Only genuine scalars — Number([5])===5, Number(true)===1 would sneak a value the
  // client never typed into the INTEGER column.
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
};

// Duration in whole seconds, 1..86400 (24 h). Thin wrapper kept for call-site clarity
// and back-compat with the previous behavior on both controllers.
const normalizeDurationSeconds = (value) => normalizeInt(value, { min: 1, max: 86400 });

// Title-case a language field (array or single string), dropping empties. Moved
// verbatim from songcontroller (was Song-only); now applied to the Catalog too so
// both sides store the same shape ("English", not "english"). null if nothing valid.
const normalizeLanguage = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;

  // Handle array of languages
  if (Array.isArray(value)) {
    const normalized = value
      .map(lang => {
        if (!lang) return null;
        const trimmed = String(lang).trim();
        if (!trimmed) return null;
        return trimmed
          .split(/\s+/)
          .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
          .join(' ');
      })
      .filter(lang => lang !== null);
    return normalized.length > 0 ? normalized : null;
  }

  // Handle single language string
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed
    .split(/\s+/)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

// Canonical mode vocabulary — MUST mirror the frontend form options
// (src/utils/songFieldOptions.ts `modeOptions`). The Song/Catalog form <select>
// matches on the exact (capitalized) value, so a lowercase "major" (as the Catalog
// historically stored) renders as an EMPTY Mode select on any Catalog copy. Normalize
// every write to the canonical spelling so both sides store one shape ("Major").
const MODE_VALUES = ['Major', 'Minor', 'Dorian', 'Phrygian', 'Lydian', 'Mixolydian', 'Aeolian', 'Locrian', 'Other'];

// Map a mode to its canonical capitalized spelling (case-insensitive). An unknown but
// non-empty value is title-cased rather than dropped (no silent loss, no 500).
// undefined -> undefined (partial PUT untouched); null/empty/non-string -> null.
const normalizeMode = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const canonical = MODE_VALUES.find(m => m.toLowerCase() === trimmed.toLowerCase());
  if (canonical) return canonical;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
};

// Trim a free-text field before persisting (title/artist/album). undefined = field absent from
// the payload -> leave it untouched on update. Whitespace-only collapses to null so a stray space
// never becomes a distinct "empty" value. Non-string (number/boolean/object) is left as-is so the
// caller's required-title check still fails on it instead of coercing it into "0"/"false".
// Shared by the song and Catalog controllers (#190 review: was copied in both).
const normalizeText = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

// #306 — a song's tuning per instrument. An explicit standard is stored as no tuning, the
// one way to say "standard"; the Other instrument has no tuning. undefined (absent on a
// partial update) and anything that isn't an object pass through untouched: unlike the
// scalar normalizers above, this one only folds, it never rejects (the column is free JSONB).
const normalizeInstrumentTuning = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const kept = {};
  for (const [instrument, tuning] of Object.entries(value)) {
    if (instrument === 'Other' || tuning === STANDARD_TUNINGS[instrument]) continue;
    kept[instrument] = tuning;
  }
  return kept;
};

module.exports = { normalizeInt, normalizeDurationSeconds, normalizeLanguage, normalizeMode, normalizeText, normalizeInstrumentTuning, MODE_VALUES };

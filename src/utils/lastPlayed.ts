// When an instrument of a song was last played (#289 review): one reading shared by the
// instrument row ("Last played: …") and the "Mark as played" panel ("Guitar · last …").
//   unknown  the song's plays didn't load (#242): shown "?"
//   never    no play on this instrument: shown "-" in the row, "never" in the panel
//   date     the latest play, formatted by the page
export type LastPlayed = { kind: 'unknown' } | { kind: 'never' } | { kind: 'date'; label: string };

// Plays are newest first (as the API returns them): the first one of the instrument is the latest.
export function lastPlayedFor(
  instrument: string,
  plays: readonly { instrumentType: string | null; playedAt: string }[],
  unknown: boolean,
  format: (iso: string | undefined) => string,
): LastPlayed {
  if (unknown) return { kind: 'unknown' };
  const latest = plays.find(play => play.instrumentType === instrument);
  return latest ? { kind: 'date', label: format(latest.playedAt) } : { kind: 'never' };
}

// The panel's wording: "last Dec 1, 2026", "never", "?".
export function sinceLabel(lastPlayed: LastPlayed): string {
  if (lastPlayed.kind === 'unknown') return '?';
  if (lastPlayed.kind === 'never') return 'never';
  return `last ${lastPlayed.label}`;
}

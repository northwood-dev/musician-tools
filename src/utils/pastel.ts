// #284 — the pastel of an active filter chip, from the filter's value (a stable hash), so the
// same filter always looks the same, wherever it shows.
export const PASTELS = ['bg-pastel-rose', 'bg-pastel-yellow', 'bg-pastel-green', 'bg-pastel-blue'] as const;
// FNV-1a, then Murmur3's final mix: short values (A, Rock, 4/4) spread over the four pastels.
export function pastelFor(value: string): (typeof PASTELS)[number] {
  let hash = 0x811c9dc5;
  for (const ch of value) {
    hash ^= ch.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return PASTELS[(hash >>> 0) % PASTELS.length];
}

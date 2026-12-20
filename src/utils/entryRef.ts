// A session entry points at a song or a topic. In the Sessions form that pointer travels as one
// string, the value of an option in the entry search: 'song:<uid>' or 'topic:<uid>'. It is built
// and read here only, never by hand (#395 review).
export type EntryRef = `song:${string}` | `topic:${string}`;

export const songRef = (uid: string): EntryRef => `song:${uid}`;
export const topicRef = (uid: string): EntryRef => `topic:${uid}`;

// The ref of a stored entry; null for an orphan (its song or topic was deleted).
export function itemRef(item: { songUid?: string | null; topicUid?: string | null }): EntryRef | null {
  if (item.songUid) return songRef(item.songUid);
  if (item.topicUid) return topicRef(item.topicUid);
  return null;
}

// What the API takes for a ref.
export function refTarget(ref: EntryRef): { songUid: string } | { topicUid: string } {
  return ref.startsWith('song:') ? { songUid: ref.slice('song:'.length) } : { topicUid: ref.slice('topic:'.length) };
}

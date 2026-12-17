import type { ComboboxOption } from '../components/Combobox';

// What the screens feed the <Combobox> brick (#313), kept out of the component file (fast refresh).

// The match every screen uses: the text typed, anywhere in the label, case aside.
export const matchesTyped = (label: string, typed: string) => label.toLowerCase().includes(typed.toLowerCase());

// Plain names as options: the name is both the value and the label (Artist, Genres…).
export const nameOptions = (names: readonly string[]): ComboboxOption[] => names.map(name => ({ value: name, label: name }));

// A playlist picker's rows (#313, #360): the playlists matching the text and not picked yet, then
// "Create playlist "…"" last when the text names no playlist (case aside, the server's lower(name)
// index), compared against every playlist, picked ones included. The song form and the Songlist's
// bulk Add to playlist share it.
export function playlistPickerOptions(
  playlists: readonly { uid: string; name: string }[],
  picked: ReadonlySet<string>,
  typed: string,
): ComboboxOption[] {
  const text = typed.trim();
  const exists = playlists.some(p => p.name.trim().toLowerCase() === text.toLowerCase());
  return [
    ...playlists.filter(p => !picked.has(p.uid) && matchesTyped(p.name, text)).map(p => ({ value: p.uid, label: p.name })),
    ...(text !== '' && !exists ? [{ value: text, label: `Create playlist "${text}"`, create: true }] : []),
  ];
}

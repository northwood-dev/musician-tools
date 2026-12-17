import type { ComboboxOption } from '../components/Combobox';

// What the screens feed the <Combobox> brick (#313), kept out of the component file (fast refresh).

// The match every screen uses: the text typed, anywhere in the label, case aside.
export const matchesTyped = (label: string, typed: string) => label.toLowerCase().includes(typed.toLowerCase());

// Plain names as options: the name is both the value and the label (Artist, Genres…).
export const nameOptions = (names: readonly string[]): ComboboxOption[] => names.map(name => ({ value: name, label: name }));

import { Combobox } from './Combobox';

// Artist / Album (story 19.11, #313): free text with suggestions, on the <Combobox> brick.
// Used by the song form and the Catalog form; the <label> stays with the caller.
// The list only suggests: any name can be typed. It opens on focus or typing when something
// matches (case-insensitive), and never as a one-item list of exactly what's typed.
export interface AutocompleteInputProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  suggestions: string[];
  disabled?: boolean;
  placeholder?: string;
  name?: string;
}

export function AutocompleteInput({ value, suggestions, ...field }: AutocompleteInputProps) {
  const matches = suggestions.filter(s => !value || s.toLowerCase().includes(value.toLowerCase()));
  const onlyWhatsTyped = matches.length === 1 && matches[0] === value;
  return (
    <Combobox
      {...field}
      value={value}
      options={onlyWhatsTyped ? [] : matches.map(s => ({ value: s, label: s }))}
      onPick={option => field.onValueChange(option.label)}
      openOnFocus
    />
  );
}

export default AutocompleteInput;

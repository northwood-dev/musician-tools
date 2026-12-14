import * as Ariakit from '@ariakit/react';
import { useState, type KeyboardEvent } from 'react';

// The type-to-filter brick (#313): a field you type in, with a list of options under it.
// Built on Ariakit's Combobox (ADR 0002): Radix has no combobox primitive. The list is drawn
// above the page (no z-index juggling, never clipped by a card), sits under the field at its
// width and flips above it near the bottom of the screen. Its look is the <Select> brick's
// (#293): roomy pills, a hover tint. The screen owns the text and which options match; the
// brick owns the list, the keyboard and the ARIA.
export interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  value: string;
  onValueChange: (text: string) => void;
  // The options to list now, already matched against the text by the screen.
  options: readonly ComboboxOption[];
  onPick: (option: ComboboxOption) => void;
  // Open the list as soon as the field gets focus (Genres, Sessions…), not only on typing.
  openOnFocus?: boolean;
  id?: string;
  name?: string;
  'aria-label'?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function Combobox({ value, onValueChange, options, onPick, openOnFocus = false, ...field }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  // Open with nothing to offer is closed: no empty list, aria-expanded false, Escape free.
  const shown = open && options.length > 0;
  return (
    <Ariakit.ComboboxProvider value={value} setValue={onValueChange} open={shown} setOpen={setOpen}>
      <Ariakit.Combobox
        {...field}
        className="input-base"
        autoComplete="off"
        onFocus={() => { if (openOnFocus) setOpen(true); }}
        onKeyDownCapture={(e: KeyboardEvent<HTMLInputElement>) => {
          // One Escape closes one thing (#38): an Escape that closes the list is used up, so the
          // page's own Escape (#187: back to the Songlist) doesn't act on it too. In the capture
          // phase: with an option highlighted, Ariakit hands the key on to that option as a new
          // event, which would close the list unmarked and reach the page (seen in Chrome).
          if (e.key === 'Escape' && shown) {
            e.preventDefault();
            setOpen(false);
          }
        }}
      />
      {/* A list with nothing to offer is never shown. */}
      {options.length > 0 && (
      <Ariakit.ComboboxPopover gutter={4} sameWidth unmountOnHide className="z-50 max-h-96 overflow-y-auto p-inside-sm listbox-surface">
        {options.map(option => (
          <Ariakit.ComboboxItem
            key={option.value}
            value={option.label}
            className="flex items-center min-h-tap-target px-inside-lg rounded-full text-sm text-text cursor-pointer data-active-item:bg-surface-hover"
            onClick={() => onPick(option)}
          >
            {option.label}
          </Ariakit.ComboboxItem>
        ))}
      </Ariakit.ComboboxPopover>
      )}
    </Ariakit.ComboboxProvider>
  );
}

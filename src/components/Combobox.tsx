import * as Ariakit from '@ariakit/react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../utils/cn';

// The type-to-filter brick (#313): a field you type in, with a list of options under it.
// Built on Ariakit's Combobox (ADR 0002): Radix has no combobox primitive. The list is drawn
// above the page (no z-index juggling, never clipped by a card), sits under the field at its
// width and flips above it near the bottom of the screen. Its look is the <Select> brick's
// (#293): roomy pills, a hover tint. The screen owns the text and which options match; the
// brick owns the list, the keyboard and the ARIA.
export interface ComboboxOption {
  value: string;
  label: string;
  // The row that creates what's typed ("Create playlist "Jazz""), set apart in the accent colour.
  create?: boolean;
}

interface ComboboxProps {
  value: string;
  onValueChange: (text: string) => void;
  // The options to list now, already matched against the text by the screen.
  options: readonly ComboboxOption[];
  onPick: (option: ComboboxOption) => void;
  // Open the list as soon as the field gets focus (Genres, Sessions…), not only on typing.
  openOnFocus?: boolean;
  // Shown in the list when nothing matches ("No genres found", or a load state with Retry);
  // without it, no list at all.
  emptyMessage?: ReactNode;
  id?: string;
  name?: string;
  'aria-label'?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function Combobox({ value, onValueChange, options, onPick, openOnFocus = false, emptyMessage, ...field }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  // Open with nothing to show is closed: no empty list, aria-expanded false, Escape free.
  const hasContent = options.length > 0 || emptyMessage !== undefined;
  const shown = open && hasContent;
  const store = Ariakit.useComboboxStore({ value, setValue: onValueChange, open: shown, setOpen });
  // ↓ on a closed list opens it with the first option highlighted (as before #313), once the
  // options are in place.
  const highlightFirst = useRef(false);
  const firstId = Ariakit.useStoreState(store, 'renderedItems')[0]?.id;
  useEffect(() => {
    if (!shown || !highlightFirst.current || !firstId) return;
    highlightFirst.current = false;
    store.setActiveId(firstId);
  }, [shown, firstId, store]);
  return (
    <Ariakit.ComboboxProvider store={store}>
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
          if (e.key === 'ArrowDown' && !shown) {
            e.preventDefault();
            highlightFirst.current = true;
            setOpen(true);
          }
        }}
      />
      {/* A list with nothing to show is never drawn. */}
      {hasContent && (
      <Ariakit.ComboboxPopover gutter={4} sameWidth portal unmountOnHide className="z-50 max-h-96 overflow-y-auto p-inside-sm listbox-surface">
        {options.map(option => (
          <Ariakit.ComboboxItem
            key={option.value}
            value={option.label}
            // The screen sets the text on a pick (the name, or empty for a multi-pick).
            setValueOnClick={false}
            className={cn(
              'flex items-center min-h-tap-target px-inside-lg rounded-full text-sm cursor-pointer data-active-item:bg-surface-hover',
              option.create ? 'text-accent-text' : 'text-text',
            )}
            onClick={() => onPick(option)}
          >
            {option.label}
          </Ariakit.ComboboxItem>
        ))}
        {options.length === 0 && (
          <div className="px-inside-lg py-inside-sm text-sm text-text-subtle">{emptyMessage}</div>
        )}
      </Ariakit.ComboboxPopover>
      )}
    </Ariakit.ComboboxProvider>
  );
}

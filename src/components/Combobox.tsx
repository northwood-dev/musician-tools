import * as Ariakit from '@ariakit/react';
import { Fragment, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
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
  // Options in a row with the same group are listed under its title (Sessions: Recent, Songs,
  // Topics), which says why one value can show twice.
  group?: string;
  // Shown after the label, inside the option (a draft's badge).
  suffix?: ReactNode;
}

// Consecutive options with the same group, in order.
function runsOf(options: readonly ComboboxOption[]) {
  const runs: { group?: string; options: ComboboxOption[] }[] = [];
  for (const option of options) {
    const last = runs[runs.length - 1];
    if (last && last.group === option.group) last.options.push(option);
    else runs.push({ group: option.group, options: [option] });
  }
  return runs;
}

// The field alone, or the field with its lead glyph laid over its start.
function FieldWithLead({ lead, children }: { lead?: ReactNode; children: ReactNode }) {
  if (lead === undefined) return <>{children}</>;
  return (
    <div className="relative">
      {/* Centred in the field's start padding (pl-inside-xl below), clear of the text. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-inside-xl flex items-center justify-center text-accent-text">{lead}</span>
      {children}
    </div>
  );
}

interface CommonProps {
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
  // From <Field>: its help or error line, and the error state.
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  // The list's accessible name ("Songs and topics"), when the field's own isn't enough.
  listLabel?: string;
  // A glyph at the start of the field, decorative (the field's name says what it does): the ＋ of
  // a field that adds (Sessions' "Add a song or topic…", #395).
  lead?: ReactNode;
  onFocus?: (event: FocusEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
}

// Two kinds of field (#372):
// - the text is the value (Artist, Album) or a search the screen empties after a pick (Add to
//   playlists, Add an entry): the screen owns the text, `value` / `onValueChange`;
// - the field holds one picked name (Filter by playlist, a Sessions entry): the screen gives the
//   name, `picked`, and gets what is typed, `onSearchChange`, to match its options. What is
//   typed only searches: the brick shows the name again on leaving, on Escape and after a pick,
//   and selects it whenever it shows it to someone in the field (on entering, on a second press,
//   after a pick), so typing replaces it. A long name ends in "…" at rest.
type TextProps = { value: string; onValueChange: (text: string) => void; pickedLabel?: never; onSearchChange?: never };
type PickedProps = { pickedLabel: string; onSearchChange: (search: string) => void; value?: never; onValueChange?: never };
type ComboboxProps = CommonProps & (TextProps | PickedProps);

export function Combobox({ value, onValueChange, pickedLabel, onSearchChange, options, onPick, openOnFocus = false, emptyMessage, className, listLabel, lead, onFocus, onBlur, ...field }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const isPicked = pickedLabel !== undefined;
  // Picked mode: null at rest (the field shows the name), the typed search otherwise.
  const [typing, setTyping] = useState<string | null>(null);
  const text = isPicked ? (typing ?? pickedLabel) : value;
  const setText = (next: string) => {
    if (isPicked) { setTyping(next); onSearchChange?.(next); } else onValueChange?.(next);
  };
  const putNameBack = () => {
    if (!isPicked || typing === null) return;
    setTyping(null);
    onSearchChange?.('');
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const inField = () => inputRef.current !== null && document.activeElement === inputRef.current;

  // Open with nothing to show is closed: no empty list, aria-expanded false, Escape free.
  const hasContent = options.length > 0 || emptyMessage !== undefined;
  const shown = open && hasContent;
  const store = Ariakit.useComboboxStore({ value: text, setValue: setText, open: shown, setOpen });
  // Whenever the field shows the name to someone in it (after a pick, on Escape, a topic just
  // created), the name is selected: typing replaces it. A pick left the caret at its end, and
  // typing added to it ("Gig Fridayjaz", #372).
  // Keyed on the value Ariakit has written in the field, a render after ours: selecting before
  // it lands, the caret would end up after the name again.
  const shownValue = Ariakit.useStoreState(store, 'value');
  useEffect(() => {
    if (isPicked && typing === null && inField()) inputRef.current?.select();
  }, [isPicked, typing, shownValue]);
  // ↓ on a closed list opens it with the first option highlighted (as before #313), once the
  // options are in place.
  const highlightFirst = useRef(false);
  const firstId = Ariakit.useStoreState(store, 'renderedItems')[0]?.id;
  // A ↓ that found nothing to highlight is spent when the list closes, never saved for later.
  useEffect(() => { if (!shown) highlightFirst.current = false; }, [shown]);
  useEffect(() => {
    if (!shown || !highlightFirst.current || !firstId) return;
    highlightFirst.current = false;
    store.setActiveId(firstId);
  }, [shown, firstId, store]);
  return (
    <Ariakit.ComboboxProvider store={store}>
      <FieldWithLead lead={lead}>
      <Ariakit.Combobox
        {...field}
        ref={inputRef}
        // A picked name is no text to correct: no red underline under the user's own names (#370).
        spellCheck={isPicked ? false : undefined}
        // A long picked name ends in "…" at rest, as in the list.
        className={cn('input-base', isPicked && 'truncate', lead !== undefined && 'pl-inside-xl', className)}
        autoComplete="off"
        onFocus={(e: FocusEvent<HTMLInputElement>) => {
          onFocus?.(e);
          if (isPicked) e.currentTarget.select();
          if (openOnFocus) setOpen(true);
        }}
        onBlur={(e: FocusEvent<HTMLInputElement>) => { onBlur?.(e); putNameBack(); }}
        onMouseDown={(e: MouseEvent<HTMLInputElement>) => {
          // A second press, the cursor already in: select the name again. On the press, not the
          // click: Chrome puts the caret under the pointer after the click (#370). Used up, the
          // press no longer opens the list through Ariakit, so it is opened here.
          if (isPicked && typing === null && inField()) {
            e.preventDefault();
            e.currentTarget.select();
          }
          if (openOnFocus) setOpen(true);
        }}
        onKeyDownCapture={(e: KeyboardEvent<HTMLInputElement>) => {
          // One Escape closes one thing (#38): an Escape that closes the list is used up, so the
          // page's own Escape (#187: back to the Songlist) doesn't act on it too. In the capture
          // phase: with an option highlighted, Ariakit hands the key on to that option as a new
          // event, which would close the list unmarked and reach the page (seen in Chrome).
          if (e.key === 'Escape' && shown) {
            e.preventDefault();
            setOpen(false);
          }
          // In the same press, Escape puts the picked name back over what was typed.
          if (e.key === 'Escape' && isPicked && typing !== null) {
            e.preventDefault();
            putNameBack();
          }
          // Enter picks the highlighted option (Ariakit) and never submits the form around the
          // field: with nothing highlighted, list open or closed, it is used up here.
          if (e.key === 'Enter' && !(shown && store.getState().activeId)) e.preventDefault();
          if (e.key === 'ArrowDown' && !shown) {
            e.preventDefault();
            // Only when there is an option to highlight: a ↓ on nothing is spent, never kept for
            // results that come later (found in Chrome on Add an entry, #337).
            highlightFirst.current = options.length > 0;
            setOpen(true);
          }
        }}
      />
      </FieldWithLead>
      {/* A list with nothing to show is never drawn. */}
      {hasContent && (
      <Ariakit.ComboboxPopover aria-label={listLabel} gutter={4} sameWidth portal unmountOnHide className="z-50 max-h-96 overflow-y-auto overflow-x-hidden p-inside-sm listbox-surface">
        {runsOf(options).map((run, r) => {
          const items = run.options.map((option, i) => (
            <Ariakit.ComboboxItem
              key={`${option.value}-${i}`}
              value={option.label}
              // The screen sets the text on a pick (the name, or empty for a multi-pick).
              setValueOnClick={false}
              className={cn(
                'flex items-center min-h-tap-target px-inside-lg rounded-full text-sm cursor-pointer data-active-item:bg-surface-hover',
                option.create ? 'text-accent-text' : 'text-text',
              )}
              // The cursor stays in the field after a pick, for the next one: a click can leave
              // focus on the option, which then disappears (#395).
              onClick={() => { onPick(option); putNameBack(); inputRef.current?.focus(); }}
            >
              {/* A long name ends in "…" at the list's width, never a sideways scroll (#370). */}
              <span className="min-w-0 truncate">{option.label}</span>
              {/* The label gives way, never what follows it (a Draft badge). */}
              {option.suffix && <span className="shrink-0">{option.suffix}</span>}
            </Ariakit.ComboboxItem>
          ));
          if (run.group === undefined) return <Fragment key={`run-${r}`}>{items}</Fragment>;
          return (
            <Ariakit.ComboboxGroup key={`run-${r}`}>
              <Ariakit.ComboboxGroupLabel className="px-inside-lg pt-inside-sm pb-inside-xs text-xs font-semibold uppercase tracking-wide text-text-subtle">
                {run.group}
              </Ariakit.ComboboxGroupLabel>
              {items}
            </Ariakit.ComboboxGroup>
          );
        })}
        {options.length === 0 && (
          <div className="px-inside-lg py-inside-sm text-sm text-text-subtle">{emptyMessage}</div>
        )}
      </Ariakit.ComboboxPopover>
      )}
    </Ariakit.ComboboxProvider>
  );
}

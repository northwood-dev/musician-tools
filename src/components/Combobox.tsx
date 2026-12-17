import * as Ariakit from '@ariakit/react';
import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type Ref } from 'react';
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
  // From <Field>: its help or error line, and the error state.
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  // The list's accessible name ("Entry 1 suggestions"), when the field's own isn't enough.
  listLabel?: string;
  onFocus?: (event: FocusEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  // The field itself (a window putting its focus there on open).
  inputRef?: Ref<HTMLInputElement>;
}

// #360: a list drawn on the body would sit under a modal window (the browser's top layer) and be
// inert there. Inside a <Dialog>, the lists are drawn in the window itself, fixed to the screen
// (the window scrolls its own content: an absolute list would be clipped by it).
const InListHost = createContext(false);
export function ComboboxListHost({ children }: { children: ReactNode }) {
  const [root] = useState(() => document.createElement('div'));
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parent = host.current;
    parent?.appendChild(root);
    return () => { root.remove(); };
  }, [root]);
  return (
    <InListHost.Provider value>
      <Ariakit.PortalContext.Provider value={root}>{children}</Ariakit.PortalContext.Provider>
      <div ref={host} />
    </InListHost.Provider>
  );
}

export function Combobox({ value, onValueChange, options, onPick, openOnFocus = false, emptyMessage, className, listLabel, onFocus, inputRef, ...field }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const inListHost = useContext(InListHost);
  // Open with nothing to show is closed: no empty list, aria-expanded false, Escape free.
  const hasContent = options.length > 0 || emptyMessage !== undefined;
  const shown = open && hasContent;
  const store = Ariakit.useComboboxStore({ value, setValue: onValueChange, open: shown, setOpen });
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
      <Ariakit.Combobox
        {...field}
        ref={inputRef}
        className={cn('input-base', className)}
        autoComplete="off"
        onFocus={(e: FocusEvent<HTMLInputElement>) => { onFocus?.(e); if (openOnFocus) setOpen(true); }}
        onKeyDownCapture={(e: KeyboardEvent<HTMLInputElement>) => {
          // One Escape closes one thing (#38): an Escape that closes the list is used up, so the
          // page's own Escape (#187: back to the Songlist) doesn't act on it too. In the capture
          // phase: with an option highlighted, Ariakit hands the key on to that option as a new
          // event, which would close the list unmarked and reach the page (seen in Chrome).
          if (e.key === 'Escape' && shown) {
            e.preventDefault();
            setOpen(false);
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
      {/* A list with nothing to show is never drawn. */}
      {hasContent && (
      <Ariakit.ComboboxPopover aria-label={listLabel} gutter={4} sameWidth portal fixed={inListHost} unmountOnHide className="z-50 max-h-96 overflow-y-auto p-inside-sm listbox-surface">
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
              onClick={() => onPick(option)}
            >
              {option.label}
              {option.suffix}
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

import * as RadixSelect from '@radix-ui/react-select';
import type { Ref } from 'react';
import { cn } from '../utils/cn';

// The drop-down menu brick (#293): replaces the native <select>, whose list was the operating
// system's menu and ignored the look. Built on Radix Select (keyboard, type-ahead, screen
// readers), styled with the tokens only. The look was chosen on the real pages (prototype
// variant C): the list opens under the field, at its width; options are roomy pills, no tick;
// the chosen one is tinted.
export interface SelectOption {
  value: string;
  label: string;
}

// An empty value shows either a grey prompt ("Select a key") or a real, always-listed empty
// choice ("All keys", "Standard tuning", "—"): never both, since the prompt would never show.
type EmptyValue =
  | { placeholder: string; emptyLabel?: never }
  | { emptyLabel: string; placeholder?: never };

interface SelectBaseProps {
  value: string;
  onValueChange: (value: string) => void;
  // A value shown as itself, or a value with its own label (an instrument's uid and its name).
  options: readonly (string | SelectOption)[];
  // On an optional field: a muted first option ("No key") that clears it, listed only while a
  // value is set.
  clearLabel?: string;
  disabled?: boolean;
  // `sm`: the small text of the Songlist sidebar's filters.
  size?: 'md' | 'sm';
  // The control props a <Field> hands its control (id, aria-describedby, aria-invalid).
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  // Lets a page point the user to the menu (focus it), like the Catalog's "Add as".
  ref?: Ref<HTMLButtonElement>;
}

export type SelectProps = SelectBaseProps & EmptyValue;

// Radix forbids an item whose value is "", so the empty value travels as this sentinel inside
// the brick; screens only ever see "".
const EMPTY = '__empty__';

// The chevron of the field, and of the scroll arrows at the ends of a long list (pointing up there).
function Chevron({ up = false }: { up?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={cn('h-4 w-4 shrink-0 text-text-subtle', up && 'rotate-180')} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Radix hides the list's scrollbar: a long list shows an arrow at the end that has more rows
// (only while there are), and scrolls on hover or press (#293 review).
const SCROLL_ARROW = 'flex items-center justify-center h-6 cursor-default';

export function Select({ value, onValueChange, options, placeholder, emptyLabel, clearLabel, disabled, size = 'md', ...rest }: SelectProps) {
  const listed = options.map(option => (typeof option === 'string' ? { value: option, label: option } : option));
  const items = [
    ...(emptyLabel ? [{ value: EMPTY, label: emptyLabel, muted: false }] : []),
    ...(!emptyLabel && clearLabel && value ? [{ value: EMPTY, label: clearLabel, muted: true }] : []),
    // A value the options don't hold (an instrument type since removed, an auto-filled key) is
    // listed first, so it still shows and is never dropped.
    ...(value && !listed.some(option => option.value === value) ? [{ value, label: value, muted: false }] : []),
    ...listed.map(option => ({ ...option, muted: false })),
  ];
  // An empty value is the "All …" option when there is one, else "" (Radix shows the prompt).
  const radixValue = value || (emptyLabel ? EMPTY : '');
  return (
    <RadixSelect.Root value={radixValue} onValueChange={v => onValueChange(v === EMPTY ? '' : v)} disabled={disabled}>
      <RadixSelect.Trigger {...rest} className={cn('input-base flex items-center justify-between gap-between-sm text-left data-placeholder:text-text-placeholder', size === 'sm' && 'text-sm')}>
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon asChild>
          <Chevron />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          // The gap under the field: between-xs (0.25rem), as .listbox-base's mt-between-xs; Radix
          // takes it in pixels.
          sideOffset={4}
          className="z-50 w-select-trigger max-h-96 overflow-hidden p-inside-sm listbox-surface"
        >
          <RadixSelect.ScrollUpButton className={SCROLL_ARROW}><Chevron up /></RadixSelect.ScrollUpButton>
          <RadixSelect.Viewport>
            {items.map(item => (
              <RadixSelect.Item
                key={item.value}
                value={item.value}
                className={cn(
                  'flex items-center min-h-tap-target px-inside-lg rounded-full text-sm text-text outline-none cursor-pointer',
                  'data-highlighted:bg-surface-hover chosen:bg-selected chosen:text-accent-text chosen:font-medium',
                  item.muted && 'text-text-muted italic',
                )}
              >
                <RadixSelect.ItemText>{item.label}</RadixSelect.ItemText>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
          <RadixSelect.ScrollDownButton className={SCROLL_ARROW}><Chevron /></RadixSelect.ScrollDownButton>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}

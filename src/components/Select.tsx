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

export interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  // A value shown as itself, or a value with its own label (an instrument's uid and its name).
  options: readonly (string | SelectOption)[];
  // The grey prompt shown while the value is empty ("Select a key").
  placeholder: string;
  // Makes the empty value a real choice, always listed ("All keys", "Standard tuning").
  emptyLabel?: string;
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

// Radix forbids an item whose value is "", so the empty value travels as this sentinel inside
// the brick; screens only ever see "".
const EMPTY = '__empty__';

export function Select({ value, onValueChange, options, placeholder, emptyLabel, clearLabel, disabled, size = 'md', ...rest }: SelectProps) {
  const items = [
    ...(emptyLabel ? [{ value: EMPTY, label: emptyLabel, muted: false }] : []),
    ...(!emptyLabel && clearLabel && value ? [{ value: EMPTY, label: clearLabel, muted: true }] : []),
    ...options.map(option => (typeof option === 'string' ? { value: option, label: option } : option)).map(option => ({ ...option, muted: false })),
  ];
  // An empty value is the "All …" option when there is one, else "" (Radix shows the prompt).
  const radixValue = value || (emptyLabel ? EMPTY : '');
  return (
    <RadixSelect.Root value={radixValue} onValueChange={v => onValueChange(v === EMPTY ? '' : v)} disabled={disabled}>
      <RadixSelect.Trigger {...rest} className={cn('input-base flex items-center justify-between gap-between-sm text-left data-placeholder:text-text-placeholder', size === 'sm' && 'text-sm')}>
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon asChild>
          <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-text-subtle" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          className="z-50 w-trigger max-h-96 overflow-hidden p-inside-sm rounded-lg border border-border-strong bg-surface-field shadow-overlay"
        >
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
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}

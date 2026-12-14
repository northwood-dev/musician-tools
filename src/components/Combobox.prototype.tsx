/* eslint-disable react-refresh/only-export-components -- PROTOTYPE, throwaway */
// PROTOTYPE (#313) — throwaway, lives on branch proto/313-ariakit-combobox only.
// Question: what should the app's type-to-filter lists look like on Ariakit's Combobox?
// Three variants of the song form's Genres and of a Sessions entry, on their real pages,
// switched with ?variant=A|B|C (no param = today's hand-written lists).
//   A — "Today's look": flat rows, tinted active row, chips under the field.
//   B — "Select look": the <Select> brick's list (roomy pills, hover tint), chips under the field.
//   C — "Chips in the field": picked genres live inside the field; the list keeps every
//       genre with a tick and stays open while picking; Sessions' Create is an accent row.
import * as Ariakit from '@ariakit/react';
import { useEffect, useState } from 'react';
import { cn } from '../utils/cn';
import { genreOptions } from '../utils/songFieldOptions';
import { RemovableChip } from './Chip';

export type ProtoVariant = 'A' | 'B' | 'C';
const VARIANTS: ProtoVariant[] = ['A', 'B', 'C'];
const NAMES: Record<ProtoVariant, string> = { A: "Today's look", B: 'Select look', C: 'Chips in the field' };

export function usePrototypeVariant(): ProtoVariant | null {
  const read = (): ProtoVariant | null => {
    const v = new URLSearchParams(window.location.search).get('variant');
    return v === 'A' || v === 'B' || v === 'C' ? v : null;
  };
  const [variant, setVariant] = useState(read);
  useEffect(() => {
    const onChange = () => setVariant(read());
    window.addEventListener('popstate', onChange);
    window.addEventListener('proto-variant', onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('proto-variant', onChange);
    };
  }, []);
  return variant;
}

export function PrototypeSwitcher() {
  const current = usePrototypeVariant();
  const variant = current ?? 'A';
  const go = (step: number) => {
    const next = VARIANTS[(VARIANTS.indexOf(variant) + step + VARIANTS.length) % VARIANTS.length];
    const url = new URL(window.location.href);
    url.searchParams.set('variant', next);
    window.history.replaceState(window.history.state, '', url);
    window.dispatchEvent(new Event('proto-variant'));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!current) return null; // only with ?variant= (and this branch never merges)
  return (
    <div className="fixed bottom-gutter left-1/2 -translate-x-1/2 z-50 flex items-center gap-between-md rounded-full bg-text text-surface px-inside-lg py-inside-sm shadow-overlay text-sm font-medium">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">←</button>
      <span>PROTOTYPE {variant} ({NAMES[variant]})</span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">→</button>
    </div>
  );
}

const POPOVER: Record<ProtoVariant, string> = {
  A: 'z-50 max-h-64 overflow-y-auto listbox-surface',
  B: 'z-50 max-h-96 overflow-y-auto p-inside-sm listbox-surface',
  C: 'z-50 max-h-96 overflow-y-auto p-inside-sm listbox-surface',
};
const ITEM: Record<ProtoVariant, string> = {
  A: 'block w-full text-left px-inside-md py-inside-sm text-sm text-text border-b border-border last:border-b-0 cursor-pointer data-active-item:bg-accent-soft',
  B: 'flex items-center min-h-tap-target px-inside-lg rounded-full text-sm text-text cursor-pointer data-active-item:bg-surface-hover',
  C: 'flex items-center gap-between-sm min-h-tap-target px-inside-lg rounded-full text-sm text-text cursor-pointer data-active-item:bg-surface-hover aria-selected:text-accent-text aria-selected:font-medium',
};
const GROUP_LABEL: Record<ProtoVariant, string> = {
  A: 'px-inside-md pt-inside-sm pb-inside-xs text-xs font-semibold uppercase tracking-wide text-text-subtle',
  B: 'px-inside-lg pt-inside-sm pb-inside-xs text-xs font-medium text-text-subtle',
  C: 'px-inside-lg pt-inside-sm pb-inside-xs text-xs font-medium text-text-subtle',
};
const EMPTY = 'px-inside-md py-inside-sm text-sm text-text-subtle';

// ---- Genres (song form) ----------------------------------------------------------------

export function GenreComboProto({ variant, currentGenres, onToggleGenre, disabled }: {
  variant: ProtoVariant;
  currentGenres: string[];
  onToggleGenre: (genre: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const matches = (g: string) => g.toLowerCase().includes(query.toLowerCase());
  const shown = variant === 'C' ? genreOptions.filter(matches) : genreOptions.filter(g => !currentGenres.includes(g) && matches(g));

  const chips = currentGenres.map(genre => (
    <RemovableChip key={genre} label={genre} onRemove={() => onToggleGenre(genre)} disabled={disabled} />
  ));

  return (
    <Ariakit.ComboboxProvider
      value={query}
      setValue={setQuery}
      selectedValue={variant === 'C' ? currentGenres : undefined}
      resetValueOnHide
    >
      {variant === 'C' ? (
        <div className="input-base flex flex-wrap items-center gap-between-sm">
          {chips}
          <Ariakit.Combobox
            placeholder={currentGenres.length ? 'Add a genre' : 'Search or select a genre'}
            className="flex-1 min-w-24 bg-transparent outline-none text-text placeholder:text-text-placeholder"
            disabled={disabled}
          />
        </div>
      ) : (
        <Ariakit.Combobox placeholder="Search or select a genre" className="input-base" disabled={disabled} />
      )}
      <Ariakit.ComboboxPopover gutter={4} sameWidth className={POPOVER[variant]}>
        {shown.map(genre => (
          <Ariakit.ComboboxItem
            key={genre}
            value={genre}
            className={ITEM[variant]}
            setValueOnClick={false}
            hideOnClick={variant !== 'C'}
            onClick={() => { onToggleGenre(genre); setQuery(''); }}
          >
            {variant === 'C' && <Ariakit.ComboboxItemCheck checked={currentGenres.includes(genre)} />}
            {genre}
          </Ariakit.ComboboxItem>
        ))}
        {shown.length === 0 && <div className={EMPTY}>No genres found</div>}
      </Ariakit.ComboboxPopover>
      {variant !== 'C' && currentGenres.length > 0 && (
        <div className="mt-between-sm flex flex-wrap gap-between-sm">{chips}</div>
      )}
    </Ariakit.ComboboxProvider>
  );
}

// ---- Sessions entry --------------------------------------------------------------------

export function SessionEntryComboProto({ variant, index, display, searchText, onSearch, onFocusReset, groups, onPick, disabled }: {
  variant: ProtoVariant;
  index: number;
  display: string;
  searchText: string;
  onSearch: (text: string) => void;
  onFocusReset: () => void;
  groups: { label: string; options: { value: string; label: string }[] }[];
  onPick: (option: { value: string }) => void;
  disabled?: boolean;
}) {
  void searchText;
  return (
    <div className="relative w-full sm:flex-1 min-w-0">
      <Ariakit.ComboboxProvider value={display} setValue={onSearch}>
        <Ariakit.Combobox
          aria-label={`Entry ${index + 1}`}
          placeholder="Search a song or topic…"
          className="input-base text-sm"
          disabled={disabled}
          onFocus={(e: React.FocusEvent<HTMLInputElement>) => { onFocusReset(); e.currentTarget.select(); }}
        />
        <Ariakit.ComboboxPopover gutter={4} sameWidth className={POPOVER[variant]} aria-label={`Entry ${index + 1} suggestions`}>
          {groups.map((group, i) => (
            <Ariakit.ComboboxGroup key={group.label}>
              {variant === 'C' && i > 0 && <Ariakit.ComboboxSeparator className="my-between-xs border-border" />}
              {!(variant === 'C' && group.label === 'Create') && (
                <Ariakit.ComboboxGroupLabel className={GROUP_LABEL[variant]}>{group.label}</Ariakit.ComboboxGroupLabel>
              )}
              {group.options.map(option => (
                <Ariakit.ComboboxItem
                  key={option.value}
                  value={option.label}
                  setValueOnClick={false}
                  className={cn(ITEM[variant], variant === 'C' && group.label === 'Create' && 'text-accent-text font-medium')}
                  onClick={() => onPick(option)}
                >
                  {variant === 'C' && group.label === 'Create' ? `+ ${option.label}` : option.label}
                </Ariakit.ComboboxItem>
              ))}
            </Ariakit.ComboboxGroup>
          ))}
        </Ariakit.ComboboxPopover>
      </Ariakit.ComboboxProvider>
    </div>
  );
}

// PROTOTYPE #293 — throwaway. Three looks for a Radix Select, switchable with ?variant=A|B|C on the
// real pages (song form: Key, Mode; Songlist sidebar: Filter by key). Lives on branch
// prototype/293-select only; never merged.
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as S from '@radix-ui/react-select';
import { cn } from '../utils/cn';

const NONE = '__none__';
const VARIANTS = { A: 'Under the field, ticks right', B: 'Over the field (macOS), ticks left', C: 'Under the field, roomy pills, no tick' } as const;
type Variant = keyof typeof VARIANTS;

function useVariant(): Variant {
  const [params] = useSearchParams();
  const v = params.get('variant');
  return v === 'B' || v === 'C' ? v : 'A';
}

function Chevron() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-text-subtle" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Tick() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-accent-text" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export interface PrototypeSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: string[];
  placeholder: string;
  // A real empty choice ("All keys"), always listed; otherwise an empty value is the placeholder,
  // and "clearLabel" ("No key") is listed once a value is set (grilling Q3).
  emptyLabel?: string;
  clearLabel?: string;
  disabled?: boolean;
  small?: boolean;
  id?: string;
  'aria-label'?: string;
}

export function PrototypeSelect({ value, onValueChange, options, placeholder, emptyLabel, clearLabel, disabled, small, ...rest }: PrototypeSelectProps) {
  const variant = useVariant();
  const items: { value: string; label: string; muted?: boolean }[] = [
    ...(emptyLabel ? [{ value: NONE, label: emptyLabel }] : []),
    ...(!emptyLabel && clearLabel && value ? [{ value: NONE, label: clearLabel, muted: true }] : []),
    ...options.map(o => ({ value: o, label: o })),
  ];
  const radixValue = value ? value : emptyLabel ? NONE : undefined;

  const content = {
    A: 'rounded-lg border border-border-strong bg-surface-field shadow-overlay overflow-hidden w-(--radix-select-trigger-width) max-h-64',
    B: 'rounded-lg border border-border-strong bg-surface-overlay shadow-overlay overflow-hidden p-inside-xs min-w-(--radix-select-trigger-width)',
    C: 'rounded-lg border border-border-strong bg-surface-field shadow-overlay overflow-hidden p-inside-sm w-(--radix-select-trigger-width) max-h-96',
  }[variant];
  const item = {
    A: 'flex items-center justify-between gap-between-sm px-inside-md py-inside-sm text-sm text-text border-b border-border last:border-b-0 outline-none cursor-pointer data-highlighted:bg-accent-soft',
    B: 'flex items-center gap-between-sm pl-inside-sm pr-inside-lg py-inside-xs text-sm text-text rounded-md outline-none cursor-pointer data-highlighted:bg-accent data-highlighted:text-text-on-accent',
    C: 'flex items-center min-h-tap-target px-inside-lg text-sm text-text rounded-full outline-none cursor-pointer data-highlighted:bg-surface-hover data-[state=checked]:bg-selected data-[state=checked]:text-accent-text data-[state=checked]:font-medium',
  }[variant];

  return (
    <S.Root value={radixValue} onValueChange={v => onValueChange(v === NONE ? '' : v)} disabled={disabled}>
      <S.Trigger
        {...rest}
        className={cn('input-base flex items-center justify-between gap-between-sm text-left data-placeholder:text-text-placeholder', small && 'text-sm')}
      >
        <S.Value placeholder={placeholder} />
        <S.Icon asChild><span><Chevron /></span></S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position={variant === 'B' ? 'item-aligned' : 'popper'}
          sideOffset={4}
          className={cn('z-50', content)}
        >
          <S.Viewport>
            {items.map(i => (
              <S.Item key={i.value} value={i.value} className={cn(item, i.muted && 'text-text-muted italic')}>
                {variant === 'B' && <span className="w-4"><S.ItemIndicator><Tick /></S.ItemIndicator></span>}
                <S.ItemText>{i.label}</S.ItemText>
                {variant === 'A' && <S.ItemIndicator><Tick /></S.ItemIndicator>}
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}

// The floating bar: ← variant →, also the arrow keys (not while typing).
export function PrototypeSwitcher293() {
  const [params, setParams] = useSearchParams();
  const variant = useVariant();
  const keys = Object.keys(VARIANTS) as Variant[];
  const go = (step: number) => {
    const next = keys[(keys.indexOf(variant) + step + keys.length) % keys.length];
    const p = new URLSearchParams(params); p.set('variant', next); setParams(p, { replace: true });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable], [role="listbox"], [role="combobox"]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (import.meta.env.PROD) return null;
  return (
    <div className="fixed bottom-between-lg left-1/2 -translate-x-1/2 z-50 flex items-center gap-between-md rounded-full bg-text text-surface px-inside-lg py-inside-sm shadow-overlay text-sm">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">←</button>
      <span>PROTOTYPE #293 · {variant} ({VARIANTS[variant]})</span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">→</button>
    </div>
  );
}

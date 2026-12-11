import { cn } from './cn';

// #269 — cn() joins classes (clsx) and lets the last of two conflicting Tailwind classes win
// (tailwind-merge), our token names included: a brick's variant and a call site's class
// never fight, and a colour token never eats a text size.
describe('cn', () => {
  it('joins classes and drops falsy ones', () => {
    expect(cn('p-4', false, undefined, 'gap-2', { hidden: false, block: true })).toBe('p-4 gap-2 block');
  });

  it('keeps the last of two conflicting utilities', () => {
    expect(cn('px-4', 'px-3')).toBe('px-3');
  });

  it('knows the intent spacings: they conflict with each other and with the default scale', () => {
    expect(cn('p-inside-lg', 'p-inside-md')).toBe('p-inside-md');
    expect(cn('p-4', 'p-inside-md')).toBe('p-inside-md');
    expect(cn('gap-between-sm', 'gap-between-lg')).toBe('gap-between-lg');
    expect(cn('px-gutter', 'px-4')).toBe('px-4');
  });

  it('knows the semantic colours: a colour token replaces a colour, never a size', () => {
    expect(cn('bg-surface', 'bg-surface-raised')).toBe('bg-surface-raised');
    expect(cn('text-sm', 'text-text-muted')).toBe('text-sm text-text-muted');
    expect(cn('text-text', 'text-text-muted')).toBe('text-text-muted');
    expect(cn('border', 'border-border')).toBe('border border-border');
    expect(cn('border-border', 'border-border-strong')).toBe('border-border-strong');
  });

  it('knows the named sizes and layouts (#278)', () => {
    expect(cn('w-full', 'w-dialog-sm')).toBe('w-dialog-sm');
    expect(cn('w-dialog-sm', 'w-dialog-md')).toBe('w-dialog-md');
    expect(cn('max-h-10', 'max-h-table-pane')).toBe('max-h-table-pane');
    expect(cn('grid-cols-2', 'grid-cols-short-long-action')).toBe('grid-cols-short-long-action');
    expect(cn('text-sm', 'text-2xs', 'text-text-subtle')).toBe('text-2xs text-text-subtle');
  });

  it('knows the radii and shadows', () => {
    expect(cn('rounded-sm', 'rounded-lg')).toBe('rounded-lg');
    expect(cn('shadow-raised', 'shadow-overlay')).toBe('shadow-overlay');
  });
});

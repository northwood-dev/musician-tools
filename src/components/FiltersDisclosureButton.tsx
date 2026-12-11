import { Card } from './Card';
import { DisclosureArrow } from './Disclosure';

export interface FiltersDisclosureButtonProps {
  open: boolean;
  onToggle: () => void;
  activeFilterCount: number;
}

// Mobile-only (< lg) disclosure toggle for the filters sidebar. Above lg the sidebar
// is shown statically, so this button is hidden. The active-filter count stays visible
// even when collapsed so no filtering is ever hidden.
export default function FiltersDisclosureButton({ open, onToggle, activeFilterCount }: FiltersDisclosureButtonProps) {
  const label = activeFilterCount > 0 ? `Filters · ${activeFilterCount}` : 'Filters';
  return (
    <Card
      as="button"
      padding="none"
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls="songs-sidebar"
      aria-label={open ? 'Hide filters' : 'Show filters'}
      className="lg:hidden w-full flex items-center justify-between px-inside-md h-10 text-sm font-semibold text-text hover:bg-surface-hover motion-safe:transition-colors"
    >
      <span>{label}</span>
      <DisclosureArrow open={open} />
    </Card>
  );
}

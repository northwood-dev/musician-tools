import { DisclosureArrow } from './Disclosure';

export interface FiltersDisclosureButtonProps {
  open: boolean;
  onToggle: () => void;
  activeFilterCount: number;
}

// Mobile-only (< lg) disclosure toggle for the filters sidebar. Above lg the sidebar
// is shown statically, so this button is hidden. The active-filter count stays visible
// even when collapsed so no filtering is ever hidden. It heads the filters card itself
// (#290): the card's first row, "Done" at its end in the edit mode.
export default function FiltersDisclosureButton({ open, onToggle, activeFilterCount }: FiltersDisclosureButtonProps) {
  const label = activeFilterCount > 0 ? `Filters · ${activeFilterCount}` : 'Filters';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls="songs-filters-body"
      aria-label={open ? 'Hide filters' : 'Show filters'}
      className="lg:hidden flex-1 flex items-center gap-between-sm self-stretch text-left text-sm font-semibold text-text"
    >
      <DisclosureArrow open={open} />
      <span>{label}</span>
    </button>
  );
}

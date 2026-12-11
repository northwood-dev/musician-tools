import { useId } from 'react';
import type { CatalogFacets } from '../services/catalogService';
import { ToggleChip } from './Chip';

type FacetKey = 'genre' | 'key' | 'mode' | 'timeSignature';
type Selected = Record<FacetKey, string[]>;

// Facet pills for the Catalog browse (story 19.3 polish). Values come from the
// server facet endpoint (distinct values present in the whole Catalog), so selecting
// a pill always matches real data — no case/accent mismatch. Multi-select within a
// dimension = OR; across dimensions = AND (handled server-side).
export default function CatalogFilters({
  facets,
  selected,
  onToggle,
}: {
  facets: CatalogFacets;
  selected: Selected;
  onToggle: (param: FacetKey, value: string) => void;
}) {
  const groups: { param: FacetKey; label: string; values: string[] }[] = [
    { param: 'genre', label: 'Genre', values: facets.genre },
    { param: 'key', label: 'Key', values: facets.key },
    { param: 'mode', label: 'Mode', values: facets.mode },
    { param: 'timeSignature', label: 'Time signature', values: facets.timeSignature },
  ];
  const visible = groups.filter(g => g.values.length > 0);
  const id = useId();
  if (visible.length === 0) return null;

  return (
    <div className="flex flex-col gap-between-md">
      {visible.map(g => (
        // A group of toggle chips named by its label (not a form field: no <Field>).
        <div key={g.param} role="group" aria-labelledby={`${id}-${g.param}`}>
          <div id={`${id}-${g.param}`} className="mb-between-xs text-sm font-medium text-text-muted">{g.label}</div>
          <div className="flex flex-wrap gap-between-sm">
            {g.values.map(v => {
              const active = selected[g.param].includes(v);
              return (
                <ToggleChip key={v} pressed={active} pastel={v} onToggle={() => onToggle(g.param, v)}>
                  {v}
                </ToggleChip>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

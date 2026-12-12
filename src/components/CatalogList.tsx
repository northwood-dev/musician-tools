import { Link, useNavigate } from 'react-router-dom';
import type { CatalogSong } from '../services/catalogService';
import type { Song } from '../services/songService';
import CatalogAddButton from './CatalogAddButton';
import type { AddAsInstrument } from '../hooks/useAddAsInstrument';
import { RowSelectionCheckbox, SelectAllCheckbox } from './SelectionCheckbox';
import { selectionCell } from '../utils/selectionCell';
import { songLabel } from '../utils/songLabel';
import { Card } from './Card';

// Filterable list of Catalog entries (story 19.3 + Add cell in 19.4). Columns Artist ·
// Title · Key · BPM (artist first, DL-18) + a trailing action cell (Add). The Title
// cell is a real <Link> (keyboard/SR); the row also navigates on mouse click. The Add
// button is a SIBLING in its own cell (never nested in the title link); its cell stops
// click propagation so pressing Add doesn't also navigate to the detail route.
// Story 22.4: the checkbox column is OPTIONAL — rendered only when `onToggle` is
// given. The list has a single consumer today, but a future read-only surface must not
// inherit a selection it has no action for.
export default function CatalogList({
  items,
  existingFor,
  addAs,
  onAdded,
  selectedUids,
  onToggle,
  allSelected,
  someSelected,
  onToggleAll,
  selectionDisabled,
  goneUids,
  onGone,
}: {
  items: CatalogSong[];
  existingFor?: (entry: CatalogSong) => Song | null;
  addAs: Pick<AddAsInstrument, 'requireChoice'>;
  onAdded?: (song: Song) => void;
  selectedUids?: Set<string>;
  onToggle?: (uid: string) => void;
  allSelected?: boolean;
  someSelected?: boolean;
  onToggleAll?: () => void;
  selectionDisabled?: boolean;
  // Entries found to be gone (#32): marked on their row, and no longer selectable.
  goneUids?: Set<string>;
  onGone?: (uid: string) => void;
}) {
  const navigate = useNavigate();
  const selectable = !!onToggle;
  return (
    <Card padding="none" className="overflow-auto max-h-table-pane">
      <table className="min-w-full text-sm">
        <thead className="sticky top-0 z-10 bg-surface-muted">
          <tr className="text-left text-text-subtle">
            {selectable && (
              <th className={selectionCell('px-inside-md py-inside-sm w-12 text-center')}>
                <SelectAllCheckbox
                  allSelected={!!allSelected}
                  someSelected={!!someSelected}
                  onToggle={() => onToggleAll?.()}
                  disabled={selectionDisabled}
                />
              </th>
            )}
            <th className="px-inside-md py-inside-sm font-medium">Artist</th>
            <th className="px-inside-md py-inside-sm font-medium">Title</th>
            <th className="px-inside-md py-inside-sm font-medium">Key</th>
            <th className="px-inside-md py-inside-sm font-medium">Mode</th>
            <th className="px-inside-md py-inside-sm font-medium text-right">Time signature</th>
            <th className="px-inside-md py-inside-sm font-medium sr-only">Add</th>
          </tr>
        </thead>
        <tbody>
          {items.map(entry => (
            <tr
              key={entry.uid}
              onClick={() => navigate(`/catalog/${entry.uid}`)}
              className="border-t border-border-subtle hover:bg-surface-hover min-w-0 cursor-pointer"
            >
              {selectable && (
                // The primitive stops the click, so ticking never navigates to the detail.
                <td className={selectionCell('px-inside-md py-inside-sm w-12 text-center')}>
                  <RowSelectionCheckbox
                    checked={!!selectedUids?.has(entry.uid)}
                    onChange={() => onToggle?.(entry.uid)}
                    label={songLabel(entry)}
                    disabled={selectionDisabled || goneUids?.has(entry.uid)}
                  />
                </td>
              )}
              <td className="px-inside-md py-inside-sm text-text whitespace-nowrap">{entry.artist || '—'}</td>
              <td className="px-inside-md py-inside-sm font-medium text-text">
                <Link to={`/catalog/${entry.uid}`} className="hover:text-accent-text">
                  {entry.title}
                </Link>
              </td>
              <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap">{entry.key || '—'}</td>
              <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap">{entry.mode || '—'}</td>
              <td className="px-inside-md py-inside-sm text-text-muted whitespace-nowrap text-right">{entry.timeSignature || '—'}</td>
              {/* Action cell: sibling of the title link; stops propagation so clicking
                  Add doesn't also trigger the row's navigate-to-detail. */}
              <td className="px-inside-md py-inside-sm whitespace-nowrap text-right" onClick={e => e.stopPropagation()}>
                <CatalogAddButton
                  size="sm"
                  entry={entry}
                  existingSong={existingFor ? existingFor(entry) : null}
                  addAs={addAs}
                  onAdded={onAdded}
                  knownGone={goneUids?.has(entry.uid)}
                  onGone={onGone}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

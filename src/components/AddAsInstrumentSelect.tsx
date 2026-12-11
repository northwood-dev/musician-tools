import { useId } from 'react';
import { cn } from '../utils/cn';
import { instrumentTypeOptions } from '../constants/instrumentTypes';
import { NO_INSTRUMENT_CHOICE } from '../hooks/useAddAsInstrument';
import type { AddAsInstrument } from '../hooks/useAddAsInstrument';

// "Add as": the instrument every add on a Catalog page uses (#34).
export default function AddAsInstrumentSelect({ addAs, disabled = false, className = '' }: {
  addAs: AddAsInstrument;
  // Locked while a batch runs: its open confirmation must keep naming what is being sent.
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const messageId = `${id}-message`;

  return (
    <div className={cn('flex flex-wrap items-center gap-x-between-md gap-y-between-xs', className)}>
      {/* An inline label, beside its select (not <Field>, which stacks the label above). */}
      <label htmlFor={id} className="text-sm font-medium text-text-muted">Add as</label>
      <div className="w-full sm:w-56">
        <select
          id={id}
          ref={addAs.selectRef}
          className="input-base text-sm"
          value={addAs.choice ?? ''}
          disabled={disabled}
          aria-describedby={addAs.needsChoice ? messageId : undefined}
          onChange={e => addAs.choose(e.target.value)}
        >
          {addAs.choice === null && <option value="" disabled>Choose an instrument</option>}
          <option value={NO_INSTRUMENT_CHOICE}>No instrument</option>
          {instrumentTypeOptions.map(instrument => (
            <option key={instrument} value={instrument}>{instrument}</option>
          ))}
        </select>
      </div>
      {addAs.needsChoice && (
        <span id={messageId} role="alert" className="text-sm text-warning">Choose an instrument first.</span>
      )}
    </div>
  );
}

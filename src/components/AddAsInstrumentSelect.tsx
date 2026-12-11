import { useId } from 'react';
import { Field } from './Field';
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
  const messageId = `${useId()}-message`;

  return (
    // An inline field: the label beside its select, the message after them.
    <Field label="Add as" layout="inline" className={className}>
      {control => (
        <>
          <div className="w-full sm:w-56">
            <select
              {...control}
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
        </>
      )}
    </Field>
  );
}

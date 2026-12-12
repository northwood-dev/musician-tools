import { useId } from 'react';
import { Field } from './Field';
import { Select } from './Select';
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
    // An inline field: the label beside its menu, the message after them.
    <Field label="Add as" layout="inline" className={className}>
      {control => (
        <>
          <div className="w-full sm:w-56">
            <Select
              {...control}
              ref={addAs.selectRef}
              value={addAs.choice ?? ''}
              onValueChange={addAs.choose}
              options={[{ value: NO_INSTRUMENT_CHOICE, label: 'No instrument' }, ...instrumentTypeOptions]}
              placeholder="Choose an instrument"
              size="sm"
              disabled={disabled}
              aria-describedby={addAs.needsChoice ? messageId : undefined}
            />
          </div>
          {addAs.needsChoice && (
            <span id={messageId} role="alert" className="text-sm text-warning">Choose an instrument first.</span>
          )}
        </>
      )}
    </Field>
  );
}

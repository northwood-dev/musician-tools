import { useId } from 'react';
import type { ReactNode } from 'react';
import { Field } from './Field';
import { Select } from './Select';
import { instrumentTypeOptions } from '../constants/instrumentTypes';
import { NO_INSTRUMENT_CHOICE } from '../hooks/useAddAsInstrument';
import type { AddAsInstrument } from '../hooks/useAddAsInstrument';

// "Add as": the instrument every add on a Catalog page uses (#34).
//
// `action` (#367): the button "Add as" sets (a collection's "Add collection to my songlist", an
// entry's "Add to my songlist"), on the same line, each at its own width, the button below on a
// narrow screen. Aligned on their bottom: on a phone "Add as" goes above its menu, and the button
// sits beside the menu, not beside the label. The message then goes under the line: inside it, it
// widened the field and dropped the button under it the moment it showed.
export default function AddAsInstrumentSelect({ addAs, disabled = false, className = '', action }: {
  addAs: AddAsInstrument;
  // Locked while a batch runs: its open confirmation must keep naming what is being sent.
  disabled?: boolean;
  className?: string;
  action?: ReactNode;
}) {
  const messageId = `${useId()}-message`;
  const message = addAs.needsChoice && (
    <span id={messageId} role="alert" className="text-sm text-warning">Choose an instrument first.</span>
  );

  const field = (
    // An inline field: the label beside its menu, the message after them (under the line when
    // there is an action).
    <Field label="Add as" layout="inline" className={action ? undefined : className}>
      {control => (
        <>
          <div className="w-full sm:w-56">
            <Select
              {...control}
              ref={addAs.menuRef}
              value={addAs.choice ?? ''}
              onValueChange={addAs.choose}
              options={[{ value: NO_INSTRUMENT_CHOICE, label: 'No instrument' }, ...instrumentTypeOptions]}
              placeholder="Choose an instrument"
              size="sm"
              disabled={disabled}
              aria-describedby={addAs.needsChoice ? messageId : undefined}
            />
          </div>
          {!action && message}
        </>
      )}
    </Field>
  );

  if (!action) return field;
  return (
    <div className={className}>
      <div className="flex flex-wrap items-end gap-between-md">
        {field}
        {action}
      </div>
      {message && <p className="mt-between-xs">{message}</p>}
    </div>
  );
}

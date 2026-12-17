import { useState, type RefObject } from 'react';
import { instrumentTypeOptions } from '../constants/instrumentTypes';
import { songService, type AddInstrumentResult } from '../services/songService';
import { Panel } from './Panel';
import { Select } from './Select';

export type InstrumentAdded = AddInstrumentResult & { instrument: string };

/**
 * #71: the Songlist's bulk "Set instrument" action. Adds one instrument type to the selected
 * songs (never replaces their instruments). Unlike "Add to playlist", it calls the service
 * itself to keep the page small; the page opens and closes it (one bulk panel at a time) and
 * decides what to do with the result.
 */
export function BulkSetInstrument({
  open,
  onOpenChange,
  selectedSongUids,
  disabled,
  onAdded,
  onFailed,
  anchor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedSongUids: string[];
  disabled: boolean;
  onAdded: (result: InstrumentAdded) => void;
  /** Nothing was changed (all or none): the panel stays open to try again. */
  onFailed: (error: unknown) => void;
  /** #362: moved into the selection bar's Actions menu, it opens at the Actions button. */
  anchor?: RefObject<HTMLElement | null>;
}) {
  const [instrument, setInstrument] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const close = () => {
    onOpenChange(false);
    setInstrument('');
  };

  const submit = async () => {
    let result: AddInstrumentResult;
    setSubmitting(true);
    try {
      result = await songService.addInstrumentToSongs(selectedSongUids, instrument);
    } catch (err) {
      console.error(err);
      onFailed(err);
      return;
    } finally {
      setSubmitting(false);
    }
    close();
    onAdded({ instrument, ...result });
  };

  // Outside press and Escape close like ✕, and like ✕ not while the add runs (#38): the
  // Panel brick (Radix Popover, #314) gives the behaviour.
  return (
    <Panel
      open={open}
      onOpenChange={next => (next ? onOpenChange(true) : close())}
      blocked={submitting}
      // #351: a secondary action of the selection bar, stuck at the bottom: it opens upward.
      side="top"
      anchor={anchor}
      trigger={<button type="button" className="btn-secondary" disabled={disabled}>Set instrument</button>}
      title="Add an instrument"
      onClose={close}
      closeDisabled={submitting}
    >
      <Select
        aria-label="Instrument to add"
        value={instrument}
        onValueChange={setInstrument}
        options={instrumentTypeOptions}
        placeholder="Choose an instrument"
        size="sm"
        disabled={submitting}
      />
      <p className="mt-between-sm mb-between-md text-xs text-text-subtle">Their other instruments stay.</p>
      <div className="flex justify-end gap-between-sm">
        <button
          type="button"
          className="btn-secondary"
          onClick={close}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => { void submit(); }}
          disabled={instrument === '' || submitting}
        >
          Add
        </button>
      </div>
    </Panel>
  );
}

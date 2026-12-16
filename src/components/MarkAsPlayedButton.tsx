import { useRef, useState } from 'react';
import { Panel, PANEL_ITEM } from './Panel';
import { Chevron } from './Chevron';
import { sinceLabel, type LastPlayed } from '../utils/lastPlayed';
import { celebratePlayed } from '../utils/celebratePlayed';

// The song's one "Mark as played" (#327, #288), on the right of the song page's title, in edit
// mode. One instrument: a click records it. Several: "Mark as played ▾" opens a panel listing
// them with their last played date ("Guitar · last Dec 1, 2026", "Bass · never"); picking one
// records it and closes the panel. A page action, so a normal-size button.
// `lastPlayed` is the same reading as the row's (utils/lastPlayed): a date, never, or unknown (#242).
// `onMark` tells whether the play was recorded: then the button celebrates (#344), from itself
// (with several instruments, the panel has closed by then).
export function MarkAsPlayedButton({
  instruments,
  lastPlayed,
  onMark,
  disabled = false,
}: {
  instruments: string[];
  lastPlayed: (instrument: string) => LastPlayed;
  onMark: (instrument: string) => Promise<boolean>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (instruments.length === 0) return null;

  const mark = async (instrument: string) => {
    if (await onMark(instrument)) celebratePlayed(button.current);
  };

  if (instruments.length === 1) {
    return (
      <button ref={button} type="button" className="btn-primary" onClick={() => { void mark(instruments[0]); }} disabled={disabled}>
        Mark as played
      </button>
    );
  }

  return (
    <Panel
      open={open}
      onOpenChange={setOpen}
      // md: wide enough for "Guitar · last Dec 1, 2026" on one line (sm is a short word's width).
      size="md"
      trigger={
        <button ref={button} type="button" className="btn-primary" disabled={disabled}>
          Mark as played <Chevron className="text-current" />
        </button>
      }
    >
      <ul>
        {instruments.map(instrument => (
          <li key={instrument}>
            <button
              type="button"
              className={PANEL_ITEM}
              onClick={() => { setOpen(false); void mark(instrument); }}
            >
              {instrument} · {sinceLabel(lastPlayed(instrument))}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

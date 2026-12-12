import { useState } from 'react';
import { Panel } from './Panel';

// The song's one "Mark as played" (#327, #288), on the right of the song page's title, in edit
// mode. One instrument: a click records it. Several: "Mark as played ▾" opens a panel listing
// them with their last played date ("Guitar · last Dec 1, 2026", "Bass · never"); picking one
// records it and closes the panel. A page action, so a normal-size button.
// `lastPlayed` is the row's formatted value: "-" (never played) reads "never", "?" (plays not
// loaded, #242) stays "?".
export function MarkAsPlayedButton({
  instruments,
  lastPlayed,
  onMark,
  disabled = false,
}: {
  instruments: string[];
  lastPlayed: (instrument: string) => string;
  onMark: (instrument: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (instruments.length === 0) return null;

  if (instruments.length === 1) {
    return (
      <button type="button" className="btn-primary" onClick={() => onMark(instruments[0])} disabled={disabled}>
        Mark as played
      </button>
    );
  }

  const since = (instrument: string) => {
    const value = lastPlayed(instrument);
    return value === '-' ? 'never' : `last ${value}`;
  };

  return (
    <Panel
      open={open}
      onOpenChange={setOpen}
      // md: wide enough for "Guitar · last Dec 1, 2026" on one line (sm is a short word's width).
      trigger={
        <button type="button" className="btn-primary" disabled={disabled}>
          Mark as played <span aria-hidden="true">▾</span>
        </button>
      }
    >
      <ul>
        {instruments.map(instrument => (
          <li key={instrument}>
            <button
              type="button"
              className="block w-full rounded-sm px-inside-sm py-inside-sm text-left text-sm text-text hover:bg-surface-hover motion-safe:transition-colors"
              onClick={() => { setOpen(false); onMark(instrument); }}
            >
              {instrument} · {since(instrument)}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

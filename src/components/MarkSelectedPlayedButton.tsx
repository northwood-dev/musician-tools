import { useRef } from 'react';
import { celebratePlayed } from '../utils/celebratePlayed';

/**
 * The Songlist selection bar's blue button (#364): mark the ticked songs as played on the
 * instrument filtered on. Shown only with a real instrument (#98: a play with no instrument feeds
 * no session). In a narrow bar (below --container-bar-wide: a phone, or a column narrowed by the
 * sidebar) it reads "Played on Guitar", its name staying whole (#362).
 */
export function MarkSelectedPlayedButton({ instrument, onMark, disabled }: {
  instrument: string;
  /** Resolves true once marked. */
  onMark: () => Promise<boolean>;
  disabled: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={button}
      type="button"
      className="btn-primary whitespace-nowrap"
      // #350: one celebration per click, however many songs were marked.
      onClick={() => { void onMark().then(ok => { if (ok) celebratePlayed(button.current); }); }}
      disabled={disabled}
      aria-label={`Mark as played on ${instrument}`}
    >
      <span className="@bar-wide:hidden">{`Played on ${instrument}`}</span>
      <span className="hidden @bar-wide:inline">{`Mark as played on ${instrument}`}</span>
    </button>
  );
}

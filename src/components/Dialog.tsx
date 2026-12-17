import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { CloseButton } from './CloseButton';
import { ComboboxListHost } from './Combobox';
import { cn } from '../utils/cn';

// The dialog block (#203): every modal window of the app (the confirmations, the
// Keyboard shortcuts help) in one frame, on the browser's own modal <dialog>:
//   - it sits in the top layer, so no portal is needed — no ancestor with a transform /
//     backdrop-filter (.glass-effect) can clip it;
//   - the page behind is inert and focus stays inside (the browser's job; jsdom can't, so
//     the tests have stand-ins and Chrome is the check).
// Title row: the title (which names the window) and the shared ✕ "Close". Escape and a click
// on the backdrop close it; the Escape is marked used, so one Escape closes one thing (page
// shortcuts ignore it, #187). On open, focus goes to `initialFocus` (a confirmation passes its
// Cancel) or the first control; on close it goes back to where it was.
const WIDTH = {
  sm: 'w-dialog-sm',
  md: 'w-dialog-md',
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type DialogProps = {
  onClose: () => void;
  title: ReactNode;
  size?: 'sm' | 'md';
  /** Where focus starts (a confirmation passes its Cancel). Pass a stable useRef: a new
   *  object on every render would close and reopen the window each time. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** A request runs (#360): the window can't be closed — ✕ disabled, Escape and the backdrop
   *  ignored — until it ends. */
  closeDisabled?: boolean;
  children: ReactNode;
};

// Shown while `open`: mounting shows it, unmounting closes it (see OpenDialog's effect).
export function Dialog({ open, ...props }: DialogProps & { open: boolean }) {
  return open ? <OpenDialog {...props} /> : null;
}

function OpenDialog({ onClose: close, title, size = 'sm', initialFocus, closeDisabled = false, children }: DialogProps) {
  const onClose = () => { if (!closeDisabled) close(); };
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);
  const releasedOnBackdrop = useRef(false);
  const titleId = useId();

  // Shown while mounted: open → showModal + focus in; unmount → close + focus back.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    const first = initialFocus?.current ?? dialog.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => {
      if (dialog.open) dialog.close();
      returnTo?.focus();
    };
  }, [initialFocus]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // The <dialog> box itself has no padding: a click whose target is the dialog element
      // landed on its backdrop (the frame's content is the inner div).
      // Close only when the press AND the release were both on the backdrop: a click event
      // lands on the element holding both, so selecting text inside and releasing outside
      // (or the reverse) would otherwise close the window.
      onMouseDown={e => { pressedOnBackdrop.current = e.target === e.currentTarget; }}
      onMouseUp={e => { releasedOnBackdrop.current = e.target === e.currentTarget; }}
      onClick={e => {
        if (e.target === e.currentTarget && pressedOnBackdrop.current && releasedOnBackdrop.current) onClose();
      }}
      onKeyDown={e => {
        // An Escape already used (a field's list closing, #360) is not this window's.
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault(); // used up: one Escape closes one thing
        onClose();
      }}
      onCancel={e => { e.preventDefault(); onClose(); }}
      // m-auto: the browser centres a modal <dialog> with margin: auto, which Tailwind 4's preflight
      // resets to 0 (every dialog sat in the top-left corner, found in #289).
      className={cn(WIDTH[size], 'm-auto rounded-lg bg-surface-overlay p-0 text-text shadow-overlay backdrop:bg-scrim-modal')}
    >
      <div className="p-inside-xl">
        <div className="mb-between-md flex items-center justify-between gap-between-md">
          <h2 id={titleId} className="text-lg font-semibold text-text">{title}</h2>
          <CloseButton label="Close" onClick={onClose} disabled={closeDisabled} className="-my-between-xs -mr-between-sm" />
        </div>
        {/* #360: a type-to-filter field's list is drawn here, above the page like the window. */}
        <ComboboxListHost>{children}</ComboboxListHost>
      </div>
    </dialog>
  );
}

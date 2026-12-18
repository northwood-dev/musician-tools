import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { FormError } from './FormError';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  isDangerous?: boolean;
  /** Shown above the buttons when `onConfirm` rejects; the window then stays open (#352). */
  errorMessage?: string;
}

// A window sits in the top layer: an error written to the page behind it can't be seen (#352,
// as #360 found for toasts). So a failed confirm shows its error here, and the window stays
// open for a retry. The caller closes it on success, and lets its `onConfirm` reject on failure.
const DEFAULT_ERROR = "Couldn't do this. Try again.";

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  onConfirm,
  onCancel,
  isDangerous = false,
  errorMessage = DEFAULT_ERROR,
}: ConfirmDialogProps) {
  // #203: built on the Dialog block (native modal <dialog>, top layer — no portal needed
  // any more to escape a .glass-effect card). Focus starts on Cancel: the safe choice, so a
  // reflex Enter never confirms a deletion.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState(false);
  // A second press while the action runs must not fire it twice (a ref: no re-render after it ends).
  const runningRef = useRef(false);

  // A reopened window starts clean.
  useEffect(() => { if (isOpen) setFailed(false); }, [isOpen]);

  const handleConfirmClick = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    // Cleared during the request, so a repeated failure re-mounts the message and is announced again.
    setFailed(false);
    try {
      await onConfirm();
    } catch (err) {
      console.error('Error in confirm callback:', err);
      setFailed(true);
    } finally {
      runningRef.current = false;
    }
  };

  // While the action runs, Cancel, ✕ and Escape do nothing: a window closed now would hide its
  // own failure, since the error shows in it (#377 review).
  const cancel = () => { if (!runningRef.current) onCancel(); };

  return (
    <Dialog open={isOpen} onClose={cancel} title={title} initialFocus={cancelRef}>
      <p className="text-text-muted mb-between-xl">{message}</p>
      {failed && <div className="mb-between-lg"><FormError message={errorMessage} /></div>}
      <div className="flex gap-between-md justify-end">
        <button ref={cancelRef} type="button" className="btn-secondary" onClick={cancel}>
          {cancelText}
        </button>
        <button type="button" className={isDangerous ? 'btn-danger' : 'btn-primary'} onClick={handleConfirmClick}>
          {confirmText}
        </button>
      </div>
    </Dialog>
  );
}

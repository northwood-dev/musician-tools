import { Notice } from './Notice';

// The app's toast (story 22.5, #352): bottom-centre, above whatever is stuck at the bottom
// (#351: the selection bar), through `bottom-above-sticky` (utils/stickyBottom.ts publishes
// the height). Raised through the toast system (contexts/ToastContext.ts), never with a
// page's own state.
//
//   success  a dark bubble, announced politely (status)
//   error    the red <Notice> with a ✕, announced at once (alert). On a phone it takes the
//            width of the page minus the gutters and its text wraps.
//
// The success's live region stays MOUNTED and only its content changes: mounting a status at
// the same moment as its text is unreliably announced by assistive tech (the region must
// pre-exist the mutation); its `aria-label` gives it a stable name to target in tests. The
// error is a <Notice> alert, mounted with its message like every error of the app: an alert
// is announced when it appears. `messageKey` remounts it for each new error, so a repeated
// one is announced again.
export type ToastTone = 'success' | 'error';

const SUCCESS_SHELL =
  'fixed bottom-above-sticky left-1/2 -translate-x-1/2 bg-inverse text-text-on-inverse text-sm px-inside-lg py-inside-sm rounded-lg shadow-overlay z-50';

// The error tone of <Notice> is see-through in dark mode, which is right on a page but not in a
// bubble floating over it: an opaque surface goes under it.
const ERROR_SHELL =
  'fixed bottom-above-sticky z-50 inset-x-gutter sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-max sm:max-w-lg rounded-lg bg-surface-raised shadow-overlay';

export function Toast({ message, tone = 'success', onDismiss, messageKey }: {
  message?: string | null;
  tone?: ToastTone;
  onDismiss?: () => void;
  messageKey?: number;
}) {
  return (
    <>
      <div role="status" aria-live="polite" aria-label="Notification">
        {message && tone === 'success' ? <div className={SUCCESS_SHELL}>{message}</div> : null}
      </div>
      {message && tone === 'error' ? (
        <div key={messageKey} className={ERROR_SHELL}>
          <Notice tone="error" onDismiss={onDismiss}>{message}</Notice>
        </div>
      ) : null}
    </>
  );
}

export default Toast;

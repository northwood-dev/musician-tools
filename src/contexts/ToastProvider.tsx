import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ToastContext } from './ToastContext';
import Toast, { type ToastTone } from '../components/Toast';

// Mounted ABOVE the router (see main.tsx) so a message raised by a page still shows after that
// page has unmounted (story 24.2): an abandoned batch, a row save that failed after leaving.
const SUCCESS_DISMISS_AFTER_MS = 2500;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: ToastTone; key: number } | null>(null);
  const countRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The toast on screen, read by dismiss without an updater (an updater may run later, after a
  // newer toast armed its own timer).
  const shownRef = useRef<string | null>(null);

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const show = useCallback((message: string, tone: ToastTone) => {
    // The newest replaces the previous one, and a pending timer must not clear it.
    clearTimer();
    countRef.current += 1;
    shownRef.current = message;
    setToast({ message, tone, key: countRef.current });
    // An error stays until its ✕ or the next toast: it must not go unseen (#352).
    if (tone === 'success') timerRef.current = setTimeout(() => { shownRef.current = null; setToast(null); }, SUCCESS_DISMISS_AFTER_MS);
  }, []);

  const close = useCallback(() => { clearTimer(); shownRef.current = null; setToast(null); }, []);
  const dismissMessage = useCallback((message: string) => {
    if (shownRef.current === message) close();
  }, [close]);

  // StrictMode mounts twice in dev and in this project's tests; without this cleanup the first
  // unmount would leave a timer that clears a message the second mount has just set.
  useEffect(() => clearTimer, []);

  // Memoised so every consumer does not re-render each time the message changes.
  const value = useMemo(() => ({
    success: (message: string) => show(message, 'success'),
    error: (message: string) => show(message, 'error'),
    dismiss: dismissMessage,
  }), [show, dismissMessage]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toast message={toast?.message} tone={toast?.tone} messageKey={toast?.key} onDismiss={close} />
    </ToastContext.Provider>
  );
}

export default ToastProvider;

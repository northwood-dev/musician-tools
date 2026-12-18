import { createContext, useContext } from 'react';

// The app's one toast system (#352). Pages raise their toasts here instead of keeping their
// own `useState` + `setTimeout` + `<Toast>` (the Songlist since #376; Sessions, Catalog,
// Profile still carry their own until #377–#379):
//
//   success  dark, gone after 2.5 s, announced politely (status)
//   error    red with a ✕, stays until dismissed or replaced, announced at once (alert)
//
// One toast at a time: the newest replaces the previous one, whatever its kind (the newest
// outcome is the one the user is waiting on, and two bubbles would overlap in the same spot).
//
// Never raise one while a modal window is open: the window sits in the top layer and hides it
// (#360). An error from inside a window shows in the window (ConfirmDialog's errorMessage).
//
// History: story 22.5 refused a global provider, because every toast then belonged to the
// page that raised it. Story 24.2 added this one for messages that must outlive their page
// (an abandoned batch, an inline row save that fails after the user left #30). #352 makes it
// the only one: a failed action must be seen where its success would be, in the same way on
// every page.
//
// Split into a .ts (context + hook) and a .tsx (component) because the ESLint rule
// `react-refresh/only-export-components` rejects a file exporting both — the same split as
// AuthContext / AuthProvider.
export interface ToastValue {
  /** A success: dark, gone after 2.5 s. */
  success: (message: string) => void;
  /** A failed action: red, stays until its ✕ or the next toast. */
  error: (message: string) => void;
  /** Takes this message away if it is still the one shown: the error of something the user
   *  then cancelled (an inline row, #378) must not linger. Any newer toast stays. */
  dismiss: (message: string) => void;
}

// A no-op default so a component used outside the provider (an isolated test, a story) does
// not crash — it simply says nothing, which is the honest degradation here.
export const ToastContext = createContext<ToastValue>({
  success: () => {},
  error: () => {},
  dismiss: () => {},
});

export function useToast(): ToastValue {
  return useContext(ToastContext);
}

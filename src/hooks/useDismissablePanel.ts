import { useEffect, useId, useRef } from 'react';

// A panel opened by a button (the bulk-bar panels, the header account panel) closes like
// its ✕ on a press outside it and on Escape — wherever focus is — and Escape gives
// focus back to the button so a keyboard user doesn't land nowhere (#38).
//
// The caller keeps its open state and its close action (the one its ✕ runs), and
// attaches `buttonRef` to the opening button and `panelRef` to the panel. `blocked`
// mirrors a disabled ✕: while a request runs, nothing closes the panel.
//
// A press on the button itself is left to the button's own toggle; otherwise the press
// would close the panel and the click would reopen it.
//
// The panel is a DISCLOSURE, not an ARIA menu (#145): no menu roles, Tab moves through it.
// `panelId` is unique per instance: put it on the panel's `id` and the button's
// `aria-controls`, so the button points to what it opened.
//
// A layer the panel opens outside itself on the page (a Select's drop-down list, drawn at the
// end of the body) is still the panel: put `onPanelMouseDown` on the panel, so a press that
// reaches it through React's tree (portals included) counts as inside.
//
// An Escape a nearer element already handled (a dialog, an autocomplete list — they call
// preventDefault) is theirs: one Escape closes one thing.
export interface UseDismissablePanelOptions {
  open: boolean;
  onClose: () => void;
  blocked?: boolean;
}

export function useDismissablePanel({ open, onClose, blocked = false }: UseDismissablePanelOptions) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Set by a press that went through the panel in React's tree, read by the document listener.
  const pressedInside = useRef(false);
  // Read at event time, so the listeners don't re-subscribe on every render.
  const latest = useRef({ onClose, blocked });
  useEffect(() => {
    latest.current = { onClose, blocked };
  });

  useEffect(() => {
    if (!open) return;
    // Each press starts unmarked; the panel's own handler marks it on its way up.
    const onPressStart = () => { pressedInside.current = false; };
    const onPress = (event: MouseEvent) => {
      if (latest.current.blocked || pressedInside.current) return;
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      latest.current.onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || latest.current.blocked) return;
      event.preventDefault(); // spent: a page shortcut on Escape must not act on it too (#187)
      latest.current.onClose();
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', onPressStart, true);
    document.addEventListener('mousedown', onPress);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPressStart, true);
      document.removeEventListener('mousedown', onPress);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onPanelMouseDown = () => { pressedInside.current = true; };

  return { buttonRef, panelRef, panelId, onPanelMouseDown };
}

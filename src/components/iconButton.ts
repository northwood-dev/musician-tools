import { cn } from '../utils/cn';

// The icon buttons (#154, #185, #287): a button whose only content is an icon or a glyph. One
// rule: it is a 36 px round, a small button's height, so a row keeps a single height.
//   ICON_BUTTON               the shape: 36 px round, visible keyboard focus, disabled state
//   + ICON_BUTTON_QUIET       inside a row, no background until hovered: the ✕ (<CloseButton>),
//                             the ⋮⋮ drag handle of the Songlist sidebar
//   ICON_BUTTON_RAISED_ROUND  standing alone as a control, raised like a secondary button: the
//                             header's menu, theme and account buttons, the Songlist sidebar's
//                             expand / collapse toggles, the Heatmap's year arrows
export const ICON_BUTTON = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm motion-safe:transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-current disabled:opacity-50 disabled:cursor-not-allowed';
export const ICON_BUTTON_QUIET = 'text-text-subtle hover:text-text hover:bg-surface-hover';
export const ICON_BUTTON_RAISED_ROUND = cn(ICON_BUTTON, 'bg-control text-text ring-1 ring-border-rest shadow-rest hover:bg-control-hover');

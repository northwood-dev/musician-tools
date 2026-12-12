import { cn } from '../utils/cn';

// The app's one arrow (#289, arrows pass): a drop-down menu's field and its scroll arrows
// (<Select>), a sorted column's direction, a collapsible row (right closed, down open), the
// Songlist sidebar's expand / collapse (right / left). Drawn in SVG, centred in its square, so it
// sits on the line's middle and turns about its own centre; a glyph (▲ ▼ ▸ » «) sits low in its
// line box. Decorative: the control around it carries the meaning (a combobox, aria-sort, a label).
const ROTATE = { down: 'rotate-0', up: 'rotate-180', right: '-rotate-90', left: 'rotate-90' } as const;

export function Chevron({ direction = 'down', className }: { direction?: 'down' | 'up' | 'right' | 'left'; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={cn('h-4 w-4 shrink-0 text-text-subtle', ROTATE[direction], className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M5 7.5l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

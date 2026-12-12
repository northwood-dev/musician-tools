import { cn } from '../utils/cn';

// The Musician Tools logo (#292): a round gradient mark with a white ♪. Round since phase B's
// rounder look (cards, fields, pills); the iPhone home-screen icon alone stays a full square, as
// iOS rounds it itself (public/, `npm run icons`). The ♪ is decorative: the name is always
// written next to the mark.
//   sm  32 px  the header
//   md  40 px  the footer, the error screen
//   lg  64 px  sign-in, register
//   xl  80 px  the home page (signed out)
// `raised` gives it the footer's soft shadow.
const SIZE = {
  sm: 'w-8 h-8 text-lg',
  md: 'w-10 h-10 text-xl',
  lg: 'w-16 h-16 text-2xl',
  xl: 'w-20 h-20 text-3xl',
} as const;

export function BrandMark({ size, raised = false }: { size: keyof typeof SIZE; raised?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'shrink-0 rounded-full bg-linear-to-br from-brand-mark-from to-brand-mark-to flex items-center justify-center text-text-on-accent font-semibold',
        SIZE[size],
        raised && 'shadow-overlay',
      )}
    >
      ♪
    </div>
  );
}

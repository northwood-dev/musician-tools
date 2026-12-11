import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// #269 — joins classes (clsx) and keeps the last of two conflicting Tailwind classes
// (tailwind-merge), so a brick's variant and a call site's class never fight. tailwind-merge
// already reads our semantic colour names as colours; our spacing names (tokens.css) must be
// declared, or `p-inside-lg p-inside-md` would keep both.
const STEPS = ['xs', 'sm', 'md', 'lg', 'xl'];
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: [
        ...STEPS.map(step => `inside-${step}`),
        ...STEPS.map(step => `between-${step}`),
        'section', 'gutter', 'tap-target', 'header', 'header-offset',
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

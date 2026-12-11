import { readFileSync } from 'fs';
import { join } from 'path';

// #270 drift guard: the global stylesheet's shared classes (buttons, fields, labels, card,
// glass, divider, gradient text, headings, body, checkboxes) are built on the design tokens
// (ADR 0001). In its @apply rules: no `dark:` (light and dark come with the tokens), no raw
// palette colour, and spacing only from the intent scale.
const CSS = readFileSync(join(__dirname, '..', 'index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const PALETTE = /^(gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand|primary)-\d+$|^(white|black)$/;
const COLOUR_UTILITY = /^(bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|from|via|to|fill|stroke|placeholder|accent|caret|decoration|divide|shadow)-(.+?)(\/\d+)?$/;
const SPACING_UTILITY = /^-?(p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)-(.+)$/;
const SCALE = /^((inside|between)-(xs|sm|md|lg|xl)|section|gutter|header|header-offset|tap-target|0|auto)$/;

// Every utility of every @apply, without its variants (hover:, focus:, disabled:…).
function appliedUtilities(css: string): { raw: string; utility: string; variants: string[] }[] {
  return [...css.matchAll(/@apply\s+([^;]+);/g)].flatMap(m => m[1].trim().split(/\s+/)).map(raw => {
    const parts = raw.replace(/!$/, '').split(':');
    return { raw, utility: parts.pop()!, variants: parts };
  });
}

export function offenders(css: string): string[] {
  const out: string[] = [];
  for (const { raw, utility, variants } of appliedUtilities(css)) {
    if (variants.includes('dark')) out.push(`${raw}: a dark: variant (light and dark come with the tokens)`);
    const colour = COLOUR_UTILITY.exec(utility);
    if (colour && PALETTE.test(colour[2])) out.push(`${raw}: a raw palette colour (use a semantic token)`);
    const spacing = SPACING_UTILITY.exec(utility);
    if (spacing && !SCALE.test(spacing[2])) out.push(`${raw}: a spacing off the intent scale`);
  }
  return out;
}

test('the guard catches what it should (probe)', () => {
  expect(offenders('.a { @apply bg-surface-raised text-text px-inside-md gap-between-sm; }')).toEqual([]);
  expect(offenders('.a { @apply dark:bg-surface; }')).toHaveLength(1);
  expect(offenders('.a { @apply hover:bg-gray-200 text-white border-brand-500/40; }')).toHaveLength(3);
  expect(offenders('.a { @apply px-3 mb-2 space-y-4; }')).toHaveLength(3);
  expect(offenders('.a { @apply text-sm font-medium rounded-lg border shadow-raised; }')).toEqual([]);
});

test('the global stylesheet is built on tokens: no dark:, no raw colour, no off-scale spacing', () => {
  expect(offenders(CSS)).toEqual([]);
});

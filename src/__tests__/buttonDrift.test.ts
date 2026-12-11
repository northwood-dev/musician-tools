import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

// #154 drift guard: buttons come from the button block — the btn-primary / btn-secondary /
// btn-danger / btn-link classes with the btn-sm size (index.css) and <CloseButton> for ✕.
// Each recipe is caught in the raw classes it had before the tokens and in its token classes.
// A hand-written button colour, or a size override on a btn-* class, fails here. Layout
// classes (w-full, mt-3, justify-center, min-h-tap-target…) stay allowed at the call site.
const SRC = join(__dirname, '..');

// Each recipe is a set of patterns that must ALL be on one line, in any order; `unless`
// exempts lines that are not buttons (chips are #159's block).
const RECIPES: { what: string; all: RegExp[]; unless?: RegExp }[] = [
  { what: 'a hand-written red (danger) button', all: [/\bbg-(red-(600|700)|danger-solid)\b/] },
  { what: 'a hand-written red outline button', all: [/\bborder-red-\d+\b/, /\btext-red-\d+\b/, /\bpx-\d/] },
  { what: 'a hand-written solid brand button', all: [/\bbg-(brand-500|accent)(?![\w-])/, /\btext-(white|text-on-accent)(?![\w-])/], unless: /\brounded-full\b|\btext-2xs\b/ },
  { what: 'a hand-written outline button', all: [/\brounded-md\b/, /\bborder-(gray-(200|300)|border|border-strong)(?![\w-])/, /\bpx-(3|inside-md)\b/, /\bpy-(1(\.5)?|inside-(xs|sm))\b/] },
  { what: 'a size override on a btn-* class (use btn-sm)', all: [/\bbtn-(primary|secondary|danger|link)\b/, /(^|[\s'"`])(p[xy]?-(\d+(\.\d+)?|inside-\w+)|text-(xs|sm|base|lg))(?=[\s'"`]|$)/] },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'test' ? [] : sourceFiles(path);
    // Stories are scanned too: they show the block, so they must use it as the app does.
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

test('no button colour or size is written by hand outside the button block', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    const rel = relative(SRC, file);
    // The chip block owns its own pill colours (#159): a chip is not a button recipe.
    if (rel === 'components/Chip.tsx') continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      // Variant classes (hover:, focus-visible:, dark:…) are states, not the recipe itself.
      const plain = line.replace(/(^|[\s'"`])[a-z-]+:[^\s'"`]+/g, '$1');
      for (const { what, all, unless } of RECIPES) {
        if (all.every(p => p.test(plain)) && !(unless && unless.test(plain))) offenders.push(`${rel}:${i + 1} — ${what}`);
      }
    });
  }
  expect(offenders).toEqual([]);
});

test('no <button> is styled as a link by hand (use btn-link)', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    const source = readFileSync(file, 'utf8');
    for (const tag of source.matchAll(/<button\b[^>]*?className=("[^"]*"|\{`[^`]*`\})/gs)) {
      const cls = tag[1];
      // Tabs (border-b-2) and the dashed "Add entry" outline are their own elements, not
      // link-looking buttons.
      if (/underline|\btext-(brand-(500|600)|accent-text)(?![\w-])/.test(cls) && !/\bbtn-/.test(cls) && !/border-b-2|border-dashed/.test(cls)) {
        offenders.push(`${relative(SRC, file)}:${source.slice(0, tag.index).split('\n').length}`);
      }
    }
  }
  expect(offenders).toEqual([]);
});

test('every ✕ / × button has a name (use <CloseButton label=…>)', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(SRC)) {
    const source = readFileSync(file, 'utf8');
    for (const tag of source.matchAll(/<button\b((?:[^>]|=>)*?)>\s*(?:<span[^>]*>)?\s*[✕×]\s*(?:<\/span>)?\s*<\/button>/gs)) {
      if (!/aria-label=/.test(tag[1])) offenders.push(`${relative(SRC, file)}:${source.slice(0, tag.index).split('\n').length}`);
    }
  }
  expect(offenders).toEqual([]);
});

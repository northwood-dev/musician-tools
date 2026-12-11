import { linesWith, readSource, sourceFiles } from '../test/driftGuard';

// #157, #272 drift guards: a labelled field comes from <Field> (label, control, help, error,
// tied together for assistive tech), its input from the shared input-base class.
//   • `label-base` at a call site is a hand-rolled field.
//   • A <label> styled by hand is one too (code review of #267: the small uppercase labels of
//     the session and topic forms, the "Add as" label beside its select). Field's labelStyle
//     (default, caps, small) and layout (stacked, inline) cover them. The precise rule:
//       – a label that names a control elsewhere (`htmlFor`) is a field label: no type class at
//         all (text size, weight, colour, uppercase, tracking);
//       – a label that wraps its control (a checkbox, a radio) may lay itself out and set the
//         size of its option text (`flex items-center gap-between-sm text-sm`), but no weight,
//         colour, uppercase or tracking: that is a form-label recipe.
//   • An input written by hand (its own border, radius or background instead of input-base:
//     the song form's recipe had been copied 16+ times, #157).
//   • An error line written by hand (`role="alert"` in text-danger) is Field's error, or
//     <FieldError> under a composite control; a form-level error is <FormError> / <Notice>.
const FIELD = 'components/Field.tsx';
const ALERT_OWNERS = [FIELD, 'components/FormError.tsx', 'components/Notice.tsx'];

export const handRolledField = (line: string) => /\blabel-base\b/.test(line);

const TEXT_SIZE = /^text-(2xs|xs|sm|base|lg|xl|[23]xl)$/;
// text-* that is neither a size nor a colour: alignment, wrapping, overflow.
const TEXT_OTHER = /^text-(left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$/;

// The classes of a static className="…" (or '…' / `…` inside {}), without their variants.
const classesOf = (tag: string) => (/className=\{?["'`]([^"'`]*)["'`]/.exec(tag)?.[1] ?? '').split(/\s+/).filter(Boolean)
  .map(c => c.split(':').pop()!);

// Each opening tag of an element of a source, whole (it may span lines; `=>` inside {} is not
// its end).
export function openingTags(source: string, element: string): string[] {
  const tags: string[] = [];
  for (const m of source.matchAll(new RegExp(`<${element}\\b`, 'g'))) {
    let depth = 0;
    for (let i = m.index! + m[0].length; i < source.length; i++) {
      if (source[i] === '{') depth += 1;
      if (source[i] === '}') depth -= 1;
      if (source[i] === '>' && depth === 0) { tags.push(source.slice(m.index!, i + 1)); break; }
    }
  }
  return tags;
}
export const labelTags = (source: string) => openingTags(source, 'label');

// A text control (an input that is not a box to tick, a select, a textarea) styled by hand: a
// border, radius or background, but not the shared input-base.
export function handWrittenInput(tag: string): boolean {
  if (/\btype="(checkbox|radio|hidden|file|range|color)"/.test(tag)) return false;
  const classes = classesOf(tag);
  return !classes.includes('input-base') && classes.some(c => /^(border|rounded|bg)(-|$)/.test(c));
}
const controlTags = (source: string) => ['input', 'select', 'textarea'].flatMap(element => openingTags(source, element));

// What makes a <label> tag a hand-styled field label (nothing when it is fine).
export function styledLabel(tag: string): string[] {
  const classes = classesOf(tag);
  const names = /\bhtmlFor=/.test(tag);
  return classes.filter(c => /^font-/.test(c) || /^(uppercase|lowercase|capitalize)$/.test(c) || /^tracking-/.test(c)
    || (/^text-/.test(c) && !TEXT_OTHER.test(c) && (names || !TEXT_SIZE.test(c))));
}

export const handWrittenError = (line: string) => /<(p|span|div)\b/.test(line) && /\brole="alert"/.test(line) && /\btext-danger\b/.test(line);

test('the guards catch what they should (probe)', () => {
  expect(handRolledField('<label htmlFor="title" className="label-base">Title</label>')).toBe(true);
  expect(handRolledField('<Field label="Title">{c => <input {...c} className="input-base" />}</Field>')).toBe(false);

  const styled = (source: string) => labelTags(source).flatMap(styledLabel);
  expect(styled('<label htmlFor="session-date" className="text-xs font-semibold uppercase tracking-wide text-text-muted">')).toHaveLength(5);
  expect(styled('<label htmlFor={id} className="text-sm font-medium text-text-muted">Add as</label>')).toHaveLength(3);
  expect(styled('<label htmlFor="bpm-min" className="block mb-between-sm text-xs text-text-muted">Min</label>')).toHaveLength(2);
  // A wrapping label may lay out and size its option text, not style itself as a form label.
  expect(styled('<label className="flex items-center gap-between-sm text-sm cursor-pointer hover:bg-surface-hover">')).toEqual([]);
  expect(styled('<label\n  key={pl.uid}\n  className="flex items-center gap-between-md cursor-pointer"\n  onClick={() => toggle()}\n>')).toEqual([]);
  expect(styled('<label className="flex items-center gap-between-sm font-medium text-text-muted">')).toHaveLength(2);
  expect(styled('<label\n  onClick={e => e.stopPropagation()}\n  className="inline-flex text-xs uppercase"\n>')).toHaveLength(1);
  expect(styled('<label htmlFor="q" className="sr-only">Search</label>')).toEqual([]);

  const inputs = (source: string) => controlTags(source).filter(handWrittenInput);
  expect(inputs('<input\n  type="text"\n  className="w-full rounded-md border border-border-strong p-inside-sm"\n/>')).toHaveLength(1);
  expect(inputs('<select className="bg-surface-sunken text-sm">')).toHaveLength(1);
  expect(inputs('<textarea {...c} className="input-base text-sm" rows={2} />')).toEqual([]);
  expect(inputs('<input type="checkbox" className="rounded-sm border-border-strong accent-accent-control" />')).toEqual([]);
  expect(inputs('<input className={inputClassName} />')).toEqual([]);

  expect(handWrittenError('<p role="alert" className="mt-between-xs text-sm text-danger">{error}</p>')).toBe(true);
  expect(handWrittenError('<FieldError className="mt-between-xs">{error}</FieldError>')).toBe(false);
  expect(handWrittenError('<span id={id} role="alert" className="text-sm text-warning">Choose an instrument first.</span>')).toBe(false);
});

test('no hand-rolled labelled field outside <Field>', () => {
  expect(linesWith(handRolledField, [FIELD])).toEqual([]);
});

test('no hand-styled <label> outside <Field>', () => {
  const offenders = sourceFiles().filter(file => file !== FIELD)
    .flatMap(file => labelTags(readSource(file)).flatMap(tag => styledLabel(tag).map(c => `${file}: ${c} in ${tag.split('\n')[0]}`)));
  expect(offenders).toEqual([]);
});

test('no text control styled by hand instead of input-base', () => {
  const offenders = sourceFiles().flatMap(file => controlTags(readSource(file)).filter(handWrittenInput).map(tag => `${file}: ${tag.split('\n')[0]}`));
  expect(offenders).toEqual([]);
});

test('no hand-written error line outside <Field> / <FieldError>, <FormError> and <Notice>', () => {
  expect(linesWith(handWrittenError, ALERT_OWNERS)).toEqual([]);
});

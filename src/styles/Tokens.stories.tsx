import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import sheet from './tokens.css?raw';
import { SectionTitle } from '../components/Section';

// #269 — the living documentation of the design tokens (ADR 0001). Everything is read from
// tokens.css itself, so this page can't drift from it. Colours are shown light AND dark side
// by side: light-dark() follows the color-scheme of the box it is painted in.

const code = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
const names = (pattern: RegExp) => [...new Set([...code.matchAll(pattern)].map(m => m[1]))];

// The semantic colours: the :root tokens given with light-dark().
const COLOURS = names(/(--[\w-]+)\s*:\s*light-dark\(/g);
const INTENT = names(/(--spacing-(?:inside|between)-[\w-]+)\s*:/g);
const LAYOUT = ['--section', '--gutter', '--spacing-tap-target', '--spacing-header', '--spacing-header-offset'];
const RADII = names(/(--radius-[\w-]+)\s*:/g);
const SHADOWS = names(/(--shadow-[\w-]+)\s*:/g);
// The named sizes, layouts and type sizes that replaced one-off arbitrary values (#278), with
// their value as written.
const NAMED = [...code.matchAll(/(--(?:(?:max-height|width|grid-template-columns)-[\w-]+|text-\d*xs))\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]);

// The group a colour belongs to, from its name. A colour no group claims lands in Other, so
// the page never hides a token.
const PATTERNS: [string, RegExp][] = [
  ['Surfaces', /^--(surface|backdrop|glass|control)/],
  ['Text', /^--text/],
  ['Lines', /^--(border|focus)/],
  ['Accent', /^--accent/],
  ['Statuses', /^--(danger|warning|success|info)/],
  ['Filter pastels', /^--pastel/],
];
const GROUPS: [string, (name: string) => boolean][] = [
  ...PATTERNS.map(([group, pattern]): [string, (name: string) => boolean] => [group, name => pattern.test(name)]),
  ['Other', name => !PATTERNS.some(([, pattern]) => pattern.test(name))],
];

function Heading({ children }: { children: ReactNode }) {
  return <SectionTitle className="mt-section mb-between-md first:mt-0">{children}</SectionTitle>;
}

function Swatch({ name, scheme }: { name: string; scheme: 'light' | 'dark' }) {
  return (
    <div style={{ colorScheme: scheme, background: 'var(--surface-raised)' }} className="flex items-center gap-between-sm rounded-md p-inside-sm">
      {/* Not a frame: the swatch has its own surface (the colour shown); the inset ring only
          outlines it, so a colour close to the card's still reads. */}
      <span className="h-8 w-8 shrink-0 rounded-md ring-1 ring-inset ring-border" style={{ background: `var(${name})` }} />
      <code className="text-xs" style={{ color: 'var(--text)' }}>{name}</code>
    </div>
  );
}

function Colours() {
  return (
    <>
      {GROUPS.map(([group, belongs]) => (
        <section key={group}>
          <Heading>{group}</Heading>
          <div className="grid grid-cols-2 gap-between-xs text-text-subtle text-xs mb-between-xs"><span>Light</span><span>Dark</span></div>
          {COLOURS.filter(belongs).map(n => (
            <div key={n} className="grid grid-cols-2 gap-between-xs mb-between-xs">
              <Swatch name={n} scheme="light" />
              <Swatch name={n} scheme="dark" />
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function Bar({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-between-md mb-between-sm">
      <code className="w-56 text-xs text-text-muted">{name}</code>
      <span className="h-4 rounded-sm bg-accent" style={{ width: `var(${name})` }} />
    </div>
  );
}

function Spacing() {
  return (
    <>
      <Heading>Spacing by intent</Heading>
      <p className="mb-between-md text-sm text-text-muted">inside: padding within a component · between: the gap between its elements.</p>
      {INTENT.map(n => <Bar key={n} name={n} />)}
      <Heading>Layout (section and gutter follow the screen)</Heading>
      {LAYOUT.map(n => <Bar key={n} name={n} />)}
      <Heading>Named sizes and layouts</Heading>
      {NAMED.map(([n, value]) => (
        <div key={n} className="flex items-center gap-between-md mb-between-sm">
          <code className="w-56 text-xs text-text-muted">{n}</code>
          <code className="text-xs text-text">{value}</code>
        </div>
      ))}
    </>
  );
}

function Shapes() {
  return (
    <>
      <Heading>Radii</Heading>
      <div className="flex gap-between-lg">
        {RADII.map(n => (
          <div key={n} className="text-center">
            <div className="h-16 w-16 border-2 border-border-strong bg-surface-raised" style={{ borderRadius: `var(${n})` }} />
            <code className="text-xs text-text-muted">{n}</code>
          </div>
        ))}
      </div>
      <Heading>Shadows</Heading>
      <div className="flex gap-between-xl">
        {SHADOWS.map(n => (
          <div key={n} className="text-center">
            <div className="h-16 w-28 rounded-lg bg-surface-raised" style={{ boxShadow: `var(${n})` }} />
            <code className="text-xs text-text-muted">{n}</code>
          </div>
        ))}
      </div>
    </>
  );
}

const meta = { title: 'Foundations/Tokens' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Colour: Story = { render: () => <Colours /> };
export const Spacings: Story = { render: () => <Spacing /> };
export const RadiiAndShadows: Story = { render: () => <Shapes /> };

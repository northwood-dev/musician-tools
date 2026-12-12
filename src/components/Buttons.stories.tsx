import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CloseButton } from './CloseButton';

// The button block (#154): four variants as classes (btn-primary, btn-secondary,
// btn-danger, btn-link) in two sizes (default, btn-sm), and <CloseButton> for ✕.
const meta = { title: 'Actions/Buttons' } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const VARIANTS = ['btn-primary', 'btn-secondary', 'btn-danger', 'btn-link'] as const;

export const Variants: Story = {
  render: () => (
    <div className="space-y-between-lg">
      {(['', 'btn-sm'] as const).map(size => (
        <div key={size} className="flex flex-wrap items-center gap-between-md">
          <span className="w-20 text-xs uppercase tracking-wide text-text-subtle">{size ? 'small' : 'default'}</span>
          {VARIANTS.map(v => (
            <button key={v} type="button" className={`${v} ${v === 'btn-link' ? '' : size}`}>{v.replace('btn-', '')}</button>
          ))}
        </div>
      ))}
    </div>
  ),
};

export const Disabled: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-between-md">
      {VARIANTS.map(v => (
        <button key={v} type="button" className={v} disabled>{v.replace('btn-', '')}</button>
      ))}
    </div>
  ),
};

export const Close: Story = {
  render: () => (
    <div className="flex items-center gap-between-md">
      <CloseButton label="Close" onClick={fn()} />
      <CloseButton label="Close (disabled)" onClick={fn()} disabled />
    </div>
  ),
};

// The two heights (#287): a normal button is a field's height, so it lines up beside one; the
// small size is for a button repeated in a list (a row, a card in a list), next to its ✕. Each
// size is also shown where it doesn't belong ("not here"), to see why.
export const Heights: Story = {
  render: () => (
    <div className="max-w-xl space-y-between-lg">
      <div className="flex gap-between-sm">
        <input className="input-base" placeholder="https://…" aria-label="Link" />
        <button type="button" className="btn-primary shrink-0">Add link</button>
        <button type="button" className="btn-secondary btn-sm shrink-0 self-center">small: not here</button>
      </div>
      <ul className="space-y-between-sm">
        {['2026-12-01 · Guitar', '2026-11-30 · Bass'].map(instrument => (
          <li key={instrument} className="flex items-center gap-between-sm rounded-lg border border-border-rest bg-surface-nested px-inside-lg py-inside-xs">
            <span className="flex-1 text-sm font-medium text-text">{instrument}</span>
            {instrument.endsWith('Bass') && <button type="button" className="btn-secondary">normal: not here</button>}
            <button type="button" className="btn-secondary btn-sm">Edit</button>
            <button type="button" className="btn-danger btn-sm">Delete</button>
          </li>
        ))}
      </ul>
    </div>
  ),
};

import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Panel } from './Panel';
import { useDismissablePanel } from '../hooks/useDismissablePanel';

// The panel block (#156): the frame of the panels that open under a button, with the
// shared hook (outside press and Escape close it).
function Demo({ size, title, closeDisabled, label, children }: { size?: 'md' | 'sm'; title?: string; closeDisabled?: boolean; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const panel = useDismissablePanel({ open, onClose: () => setOpen(false) });
  return (
    <div className="flex min-h-64 justify-end pr-inside-lg">
      <div className="relative">
        <button ref={panel.buttonRef} type="button" className="btn-primary btn-sm" aria-expanded={open} aria-controls={panel.panelId} onClick={() => setOpen(o => !o)}>{label}</button>
        {open && (title
          ? <Panel panel={panel} size={size} title={title} onClose={() => setOpen(false)} closeDisabled={closeDisabled}>{children}</Panel>
          : <Panel panel={panel} size={size}>{children}</Panel>)}
      </div>
    </div>
  );
}

const meta = { title: 'Layout/Panel' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const BulkAction: Story = {
  render: () => (
    <Demo label="Add to playlist" title="Select playlists">
      <div className="space-y-between-sm text-sm text-text-muted">
        <label className="flex items-center gap-between-sm"><input type="checkbox" /> Warmups</label>
        <label className="flex items-center gap-between-sm"><input type="checkbox" /> Gig set</label>
      </div>
      <div className="mt-between-md flex justify-end gap-between-sm">
        <button type="button" className="btn-secondary btn-sm">Cancel</button>
        <button type="button" className="btn-primary btn-sm">Add</button>
      </div>
    </Demo>
  ),
};

export const AccountLinks: Story = {
  render: () => (
    <Demo label="Account" size="sm">
      <a href="#profile" className="block px-inside-lg py-inside-sm text-sm text-text-muted hover:bg-surface-hover">Profile</a>
      <button type="button" className="block w-full px-inside-lg py-inside-sm text-left text-sm text-text-muted hover:bg-surface-hover">Sign out</button>
    </Demo>
  ),
};

export const WhileSaving: Story = {
  render: () => (
    <Demo label="Set instrument" title="Add an instrument" closeDisabled>
      <p className="text-sm text-text-muted">Adding Bass to 3 songs…</p>
    </Demo>
  ),
};

// #198: `inline` opens in the flow, full width — for a container that clips overflow,
// like the Songlist sidebar's "+ Add filter".
function InlineDemo() {
  const [open, setOpen] = useState(true);
  const panel = useDismissablePanel({ open, onClose: () => setOpen(false) });
  return (
    <div className="w-72 overflow-hidden rounded-lg border border-border p-inside-lg">
      <button ref={panel.buttonRef} type="button" className="btn-secondary btn-sm w-full" aria-expanded={open} aria-controls={panel.panelId} onClick={() => setOpen(o => !o)}>+ Add filter</button>
      {open && (
        <Panel panel={panel} size="sm" inline>
          <button type="button" className="block w-full px-inside-lg py-inside-sm text-left text-sm text-text-muted hover:bg-surface-hover">Key filters</button>
          <button type="button" className="block w-full px-inside-lg py-inside-sm text-left text-sm text-text-muted hover:bg-surface-hover">Mode filters</button>
        </Panel>
      )}
    </div>
  );
}

export const Inline: Story = { render: () => <InlineDemo /> };

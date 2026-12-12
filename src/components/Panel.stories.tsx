import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Panel } from './Panel';

// The panel block (#156, on Radix Popover since #314): the panels that open under a button.
// Outside press and Escape close them; click the button to reopen.
function Demo({ size, width, title, closeDisabled, label, children }: { size?: 'md' | 'sm'; width?: 'trigger'; title?: string; closeDisabled?: boolean; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const trigger = <button type="button" className={width ? 'btn-secondary w-full' : 'btn-primary'}>{label}</button>;
  return (
    <div className="flex min-h-64 justify-end pr-inside-lg">
      <div className={width ? 'w-72' : undefined}>
        {title
          ? <Panel open={open} onOpenChange={setOpen} trigger={trigger} size={size} width={width} title={title} onClose={() => setOpen(false)} closeDisabled={closeDisabled}>{children}</Panel>
          : <Panel open={open} onOpenChange={setOpen} trigger={trigger} size={size} width={width}>{children}</Panel>}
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
        <button type="button" className="btn-secondary">Cancel</button>
        <button type="button" className="btn-primary">Add</button>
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

// A panel as wide as its button (the Songlist sidebar's "+ Add filter", #315).
export const TriggerWidth: Story = {
  render: () => (
    <Demo label="+ Add filter" size="sm" width="trigger">
      <button type="button" className="block w-full px-inside-lg py-inside-sm text-left text-sm text-text-muted hover:bg-surface-hover">Key filters</button>
      <button type="button" className="block w-full px-inside-lg py-inside-sm text-left text-sm text-text-muted hover:bg-surface-hover">Time signature filters</button>
    </Demo>
  ),
};

import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Panel } from './Panel';

// The panel block (#156, on Radix Popover since #314): the panels that open under a button.
// Outside press and Escape close them; click the button to reopen.
function Demo({ size, title, closeDisabled, label, children }: { size?: 'md' | 'sm'; title?: string; closeDisabled?: boolean; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const trigger = <button type="button" className="btn-primary">{label}</button>;
  return (
    <div className="flex min-h-64 justify-end pr-inside-lg">
      {title
        ? <Panel open={open} onOpenChange={setOpen} trigger={trigger} size={size} title={title} onClose={() => setOpen(false)} closeDisabled={closeDisabled}>{children}</Panel>
        : <Panel open={open} onOpenChange={setOpen} trigger={trigger} size={size}>{children}</Panel>}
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

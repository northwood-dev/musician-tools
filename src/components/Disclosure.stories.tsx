import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from './Card';
import { Disclosure } from './Disclosure';
import { CloseButton } from './CloseButton';

// The collapsible-header block (#182): the same header in the Songlist sidebar and in the
// song form; only the body keeps its context's style. A sidebar section sits in a <Card>.
function Demo({ initial, title, card = false, className, bodyClassName, aside, children }: { initial: boolean; title: ReactNode; card?: boolean; className?: string; bodyClassName: string; aside?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(initial);
  const disclosure = (
    <Disclosure title={title} open={open} onToggle={() => setOpen(o => !o)} className={className} bodyClassName={bodyClassName} aside={aside}>
      {children}
    </Disclosure>
  );
  return <div className="max-w-md">{card ? <Card padding="none">{disclosure}</Card> : disclosure}</div>;
}

const SIDEBAR = { card: true, bodyClassName: 'p-inside-lg border-t border-border-subtle text-sm text-text-muted' };
const FORM = { className: 'border border-border rounded-md divide-y divide-border', bodyClassName: 'p-inside-md bg-surface-muted rounded-b-md text-sm text-text-muted' };

const meta = { title: 'Layout/Disclosure' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SidebarClosed: Story = { render: () => <Demo initial={false} title="Genre filters" {...SIDEBAR}>Rock · Jazz · Metal</Demo> };
export const SidebarOpen: Story = { render: () => <Demo initial title="Genre filters" {...SIDEBAR}>Rock · Jazz · Metal</Demo> };
export const FormDetails: Story = { render: () => <Demo initial title="Details" {...FORM}>Genres, key, BPM…</Demo> };
export const WithContentOnTheRight: Story = {
  render: () => (
    <Demo
      initial={false}
      title="Guitar"
      {...FORM}
      aside={<>
        <span className="text-sm text-text-muted whitespace-nowrap">Last played: <span className="font-medium">2 days ago</span></span>
        <button type="button" className="btn-primary btn-sm whitespace-nowrap">Mark as played</button>
        <CloseButton label="Remove Guitar" onClick={() => {}} />
      </>}
    >
      Difficulty, tuning, technique…
    </Demo>
  ),
};

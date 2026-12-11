import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from './Card';
import { SectionTitle } from './Section';

// The card brick (#271): one surface, three paddings. A card is a container: what it holds
// can follow its own width (@sm:, @md:…), here a list that turns into two columns.
const meta = { title: 'Layout/Card', component: Card } satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Paddings: Story = {
  render: () => (
    <div className="flex flex-col gap-between-lg max-w-xl">
      <Card padding="md"><p className="text-sm text-text-muted">md: the usual card.</p></Card>
      <Card padding="lg"><p className="text-sm text-text-muted">lg: a roomy one, for a form or a recap.</p></Card>
      <Card padding="none" className="overflow-hidden">
        <ul className="divide-y divide-border text-sm text-text">
          <li className="p-inside-md">none: a list or table that runs edge to edge</li>
          <li className="p-inside-md">Pixies — Where Is My Mind?</li>
        </ul>
      </Card>
    </div>
  ),
};

export const FollowsItsWidth: Story = {
  render: () => (
    <div className="flex flex-col gap-between-lg">
      {['max-w-xs', 'max-w-2xl'].map(width => (
        <Card key={width} className={width}>
          <SectionTitle level={3}>Instruments</SectionTitle>
          <ul className="mt-between-sm grid grid-cols-1 gap-between-sm text-sm text-text-muted @md:grid-cols-2">
            <li>Guitar</li><li>Bass</li><li>Drums</li><li>Keys</li>
          </ul>
        </Card>
      ))}
    </div>
  ),
};

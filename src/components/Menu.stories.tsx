import type { Meta, StoryObj } from '@storybook/react-vite';
import { Menu } from './Menu';

// The menu brick (#351, Radix DropdownMenu): a button opening a short list of actions, by group,
// a destructive one in red. Arrows move, Enter chooses, Escape or an outside press closes.
const noop = () => {};

const meta = { title: 'Layout/Menu' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SelectionActions: Story = {
  render: () => (
    <div className="flex min-h-64 items-end justify-end pr-inside-lg">
      <Menu
        side="top"
        trigger={<button type="button" className="btn-secondary">Actions</button>}
        groups={[
          [{ label: 'Clear selection', onSelect: noop }, { label: 'Add to playlist', onSelect: noop }, { label: 'Set instrument', onSelect: noop }],
          [{ label: 'Delete selected', onSelect: noop, tone: 'danger' }],
        ]}
      />
    </div>
  ),
};

export const WithADisabledItem: Story = {
  render: () => (
    <div className="flex min-h-64 justify-end pr-inside-lg">
      <Menu
        trigger={<button type="button" className="btn-secondary">Actions</button>}
        groups={[[{ label: 'Delete selected', onSelect: noop, tone: 'danger', disabled: true }]]}
      />
    </div>
  ),
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Chip, CountBadge, RemovableChip, ToggleChip, Tag } from './Chip';
import { CloseButton } from './CloseButton';

// The chip block (#159): removable, toggle, static (holding a link and its own ✕) and tag.
const meta = { title: 'Forms/Chips' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const All: Story = {
  render: () => (
    <div className="space-y-between-lg">
      <div className="flex flex-wrap gap-between-sm">
        <RemovableChip label="Rock" onRemove={fn()} />
        <RemovableChip label="Warmups" onRemove={fn()} dimmed ariaLabel="Warmups, being removed — click to keep" />
        <RemovableChip label="Jazz" onRemove={fn()} disabled />
        <RemovableChip label="Gig set" onRemove={fn()} busy />
      </div>
      <div className="flex flex-wrap gap-between-sm">
        <ToggleChip pressed onToggle={fn()}>Rock</ToggleChip>
        <ToggleChip pressed={false} onToggle={fn()}>Reggae</ToggleChip>
        <ToggleChip pressed={false} onToggle={fn()} disabled>Disabled</ToggleChip>
      </div>
      <div className="flex flex-wrap items-center gap-between-sm">
        <Chip>
          <a href="#yt" className="hover:underline">YouTube</a>
          <CloseButton label="Remove YouTube link" onClick={fn()} tone="inherit" className="-my-between-xs -mr-between-sm" />
        </Chip>
        <Tag>Draft</Tag>
        <button type="button" className="btn-secondary btn-sm" aria-label="Suggestions, 3 waiting">Suggestions<CountBadge count={3} /></button>
      </div>
    </div>
  ),
};

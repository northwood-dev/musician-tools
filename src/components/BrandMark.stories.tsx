import type { Meta, StoryObj } from '@storybook/react-vite';
import { BrandMark } from './BrandMark';

// The logo brick (#292): round, at the four sizes the pages use.
const meta = { title: 'Brand/BrandMark', component: BrandMark } satisfies Meta<typeof BrandMark>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Sizes: Story = {
  args: { size: 'sm' }, // required by the type; the render shows every size
  render: () => (
    <div className="flex items-end gap-between-lg">
      <BrandMark size="sm" />
      <BrandMark size="md" raised />
      <BrandMark size="lg" />
      <BrandMark size="xl" />
    </div>
  ),
};

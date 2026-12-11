import type { Meta, StoryObj } from '@storybook/react-vite';
import { Section, SectionTitle } from './Section';

// A page section and its title (#271): one recipe per heading level. The container that
// stacks sections spaces them with gap-section, which follows the screen.
const meta = { title: 'Layout/Section', component: Section } satisfies Meta<typeof Section>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Stacked: Story = {
  render: () => (
    <div className="flex flex-col gap-section max-w-xl">
      <Section title="Display name" description="Shown to the people you share playlists with.">
        <input className="input-base" placeholder="Display name" aria-label="Display name" />
      </Section>
      <Section title="Password">
        <button type="button" className="btn-primary self-start">Change password</button>
      </Section>
    </div>
  ),
};

export const Levels: Story = {
  render: () => (
    <div className="flex flex-col gap-between-md">
      <SectionTitle>Level 2: a page section</SectionTitle>
      <SectionTitle level={3}>Level 3: a group inside a section</SectionTitle>
      <SectionTitle size="sm">Small: a block inside a form or a sidebar</SectionTitle>
    </div>
  ),
};

import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Field } from './Field';
import { Select } from './Select';

// The drop-down menu brick (#293), in its states. Open a menu to see the list: under the field,
// roomy pills, the chosen option tinted. Toggle the theme in the toolbar for dark.
const meta = { title: 'Forms/Select' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const KEYS = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function Menu({ label, initial = '', ...props }: { label: string; initial?: string } & Omit<React.ComponentProps<typeof Select>, 'value' | 'onValueChange'>) {
  const [value, setValue] = useState(initial);
  return <Field label={label}>{c => <Select {...c} {...props} value={value} onValueChange={setValue} />}</Field>;
}

export const States: Story = {
  render: () => (
    <div className="max-w-xs flex flex-col gap-between-lg">
      <Menu label="Key (empty: the prompt)" options={KEYS} placeholder="Select a key" clearLabel="No key" />
      <Menu label="Key (set: “No key” clears it)" initial="E" options={KEYS} placeholder="Select a key" clearLabel="No key" />
      <Menu label="Filter by key (“All keys” is a real choice)" options={KEYS} placeholder="All keys" emptyLabel="All keys" />
      <Menu label="Disabled" initial="E" options={KEYS} placeholder="Select a key" disabled />
    </div>
  ),
};

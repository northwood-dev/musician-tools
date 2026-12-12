import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Field } from './Field';
import { Select, type SelectProps } from './Select';

// The drop-down menu brick (#293), in its states. Open a menu to see the list: under the field,
// roomy pills, the chosen option tinted. Toggle the theme in the toolbar for dark.
const meta = { title: 'Forms/Select' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const KEYS = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

type MenuProps = { label: string; initial?: string } & DistributiveOmit<SelectProps, 'value' | 'onValueChange'>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function Menu({ label, initial = '', ...props }: MenuProps) {
  const [value, setValue] = useState(initial);
  return <Field label={label}>{c => <Select {...c} {...(props as DistributiveOmit<SelectProps, 'value' | 'onValueChange'>)} value={value} onValueChange={setValue} />}</Field>;
}

export const States: Story = {
  render: () => (
    <div className="max-w-xs flex flex-col gap-between-lg">
      <Menu label="Key (empty: the prompt)" options={KEYS} placeholder="Select a key" clearLabel="No key" />
      <Menu label="Key (set: “No key” clears it)" initial="E" options={KEYS} placeholder="Select a key" clearLabel="No key" />
      <Menu label="Filter by key (“All keys” is a real choice)" options={KEYS} emptyLabel="All keys" />
      <Menu label="Disabled" initial="E" options={KEYS} placeholder="Select a key" disabled />
    </div>
  ),
};

// The list itself, opened on load: the chosen option tinted, the hovered one lighter, and the
// arrow at the end of a list longer than about seven rows.
export const Open: Story = {
  render: () => (
    <div className="max-w-xs">
      <Menu label="Key" initial="E" options={KEYS} placeholder="Select a key" clearLabel="No key" />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: 'Key' }));
  },
};

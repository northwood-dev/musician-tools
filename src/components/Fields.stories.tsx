import type { Meta, StoryObj } from '@storybook/react-vite';
import { Field } from './Field';
import { Select } from './Select';

// The field block: the <Field> brick (#272) around the shared input-base control (#157),
// in its states. Field ties the label, the help and the error to the control.
const meta = { title: 'Forms/Fields' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const States: Story = {
  render: () => (
    <div className="max-w-md flex flex-col gap-between-lg">
      <Field label="Title">{c => <input {...c} className="input-base" placeholder="Wonderwall" />}</Field>
      <Field label="Instrument">
        {c => <Select {...c} value="Guitar" onValueChange={() => {}} options={['Guitar', 'Bass']} placeholder="Select an instrument" />}
      </Field>
      <Field label="Duration" help="Minutes and seconds." error="Use minutes and seconds, e.g. 3:45.">
        {c => <input {...c} className="input-base" defaultValue="9:99" />}
      </Field>
      <Field label="Disabled">{c => <input {...c} className="input-base" defaultValue="Saving…" disabled />}</Field>
      {/* A text area grows with its content, 2 to 10 lines, then scrolls (#286). */}
      <Field label="Notes" help="Only you see them.">{c => <textarea {...c} className="input-base" rows={2} />}</Field>
      <Field label="Long notes">
        {c => <textarea {...c} className="input-base" rows={2} defaultValue={Array.from({ length: 14 }, (_, i) => `Line ${i + 1}: practice the bridge slowly, then at tempo.`).join('\n')} />}
      </Field>
      <Field label="Date" labelStyle="caps">{c => <input {...c} type="date" className="input-base text-sm" />}</Field>
      <Field label="Min" labelStyle="small">{c => <input {...c} type="number" className="input-base text-sm" placeholder="e.g. 90" />}</Field>
      <Field label="Add as" layout="inline">
        {c => <div className="w-full sm:w-56"><Select {...c} size="sm" value="Guitar" onValueChange={() => {}} options={['Guitar']} placeholder="Choose an instrument" /></div>}
      </Field>
      <Field label="Search the Catalog" labelHidden>
        {c => <input {...c} className="input-base" placeholder="Search by artist or title" />}
      </Field>
    </div>
  ),
};

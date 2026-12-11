import type { Meta, StoryObj } from '@storybook/react-vite';
import { Field } from './Field';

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
        {c => <select {...c} className="input-base"><option>Guitar</option><option>Bass</option></select>}
      </Field>
      <Field label="Duration" help="Minutes and seconds." error="Use minutes and seconds, e.g. 3:45.">
        {c => <input {...c} className="input-base" defaultValue="9:99" />}
      </Field>
      <Field label="Disabled">{c => <input {...c} className="input-base" defaultValue="Saving…" disabled />}</Field>
      <Field label="Notes" help="Only you see them.">{c => <textarea {...c} className="input-base" rows={3} />}</Field>
      <Field label="Search the Catalog" labelHidden>
        {c => <input {...c} className="input-base" placeholder="Search by artist or title" />}
      </Field>
    </div>
  ),
};

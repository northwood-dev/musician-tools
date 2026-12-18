import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Field } from './Field';
import { Combobox, type ComboboxOption } from './Combobox';
import { Tag } from './Chip';

// The type-to-filter brick (#313), in its cases. Type in a field to see the list: drawn above
// the page, the <Select> brick's pills, the hovered or highlighted option tinted. ↓ opens it with
// the first option highlighted. Toggle the theme in the toolbar for dark.
const meta = { title: 'Forms/Combobox' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const ARTISTS = ['Pixies', 'The Breeders', 'The Clash', 'Queen', 'Radiohead', 'The Cranberries'];
const matching = (all: readonly ComboboxOption[], text: string) =>
  all.filter(o => o.label.toLowerCase().includes(text.trim().toLowerCase()));

// Free text with suggestions (Artist, Album): any name can be typed.
function FreeText() {
  const [text, setText] = useState('');
  const options = matching(ARTISTS.map(a => ({ value: a, label: a })), text);
  return (
    <Field label="Artist">
      {c => <Combobox {...c} value={text} onValueChange={setText} options={options} onPick={o => setText(o.label)} openOnFocus />}
    </Field>
  );
}

// Titled groups, the same value in two of them, and a Create row last (a Sessions entry). The
// field holds one picked name (#372): selected on entering and after a pick, typing searches,
// leaving or Escape puts the name back.
function Grouped() {
  const [picked, setPicked] = useState('');
  const [search, setSearch] = useState('');
  const options: ComboboxOption[] = [
    ...matching([{ value: 'song:1', label: 'Pixies — Debaser', group: 'Recent' }], search),
    ...matching([
      { value: 'song:1', label: 'Pixies — Debaser', group: 'Songs' },
      { value: 'song:2', label: 'The Breeders — Cannonball', group: 'Songs' },
    ], search),
    ...matching([{ value: 'topic:1', label: 'Pentatonic scale', group: 'Topics' }], search),
    ...(search.trim() ? [{ value: 'create', label: `Create topic "${search.trim()}"`, group: 'Create', create: true }] : []),
  ];
  return (
    <Field label="Entry 1">
      {c => <Combobox {...c} placeholder="Search a song or topic…" pickedLabel={picked} onSearchChange={setSearch} options={options}
        onPick={o => setPicked(o.create ? search.trim() : o.label)} openOnFocus />}
    </Field>
  );
}

// Nothing matches: the list says so (Genres, Languages).
function WithEmptyMessage() {
  const [text, setText] = useState('zzz');
  return (
    <Field label="Genres">
      {c => <Combobox {...c} value={text} onValueChange={setText} options={[]} onPick={() => {}} emptyMessage="No genres found" openOnFocus />}
    </Field>
  );
}

// Content after the label: a draft's badge (Add an entry).
function WithSuffix() {
  const [text, setText] = useState('');
  const options = matching([
    { value: 'c1', label: 'Radiohead — Creep' },
    { value: 'c2', label: 'The Cranberries — Zombie', suffix: <span className="ml-between-sm"><Tag>Draft</Tag></span> },
  ], text);
  return (
    <Field label="Add an entry">
      {c => <Combobox {...c} placeholder="Search by artist or title…" value={text} onValueChange={setText} options={options} onPick={() => setText('')} openOnFocus />}
    </Field>
  );
}

// A name longer than the list (#370): it ends in "…", no sideways scroll; a badge keeps its size.
// Picked, a long name ends in "…" in the field too at rest (#372).
function LongNames() {
  const [picked, setPicked] = useState('Songs for the long winter rehearsals before the spring tour');
  const [search, setSearch] = useState('');
  const options = matching([
    { value: 'p1', label: 'Songs for the long winter rehearsals before the spring tour' },
    { value: 'p2', label: 'Gig Friday' },
    { value: 'p3', label: 'The Cranberries — Zombie (live acoustic version, slower tempo)', suffix: <span className="ml-between-sm"><Tag>Draft</Tag></span> },
  ], search);
  return (
    <div className="max-w-60">
      <Field label="Filter by playlist">
        {c => <Combobox {...c} placeholder="All playlists" pickedLabel={picked} onSearchChange={setSearch} options={options} onPick={o => setPicked(o.label)} openOnFocus />}
      </Field>
    </div>
  );
}

export const Cases: Story = {
  render: () => (
    <div className="max-w-md flex flex-col gap-between-lg">
      <FreeText />
      <Grouped />
      <WithEmptyMessage />
      <WithSuffix />
      <LongNames />
    </div>
  ),
};

// The grouped list, opened on load.
export const Open: Story = {
  render: () => (
    <div className="max-w-md">
      <Grouped />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: 'Entry 1' }));
  },
};

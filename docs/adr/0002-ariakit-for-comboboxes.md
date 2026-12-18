# 0002 — Ariakit for comboboxes, Radix for the rest

- **Status:** accepted, 2026-12-14 (#313)

The app's type-to-filter lists (Artist, Album, Genres, Languages, Add to playlists, a Sessions entry, Add an entry) were six hand-written ARIA comboboxes. Each closed on a blur `setTimeout`, was stacked by hand-tuned `z-index` values and had its own copy of the keyboard logic. Radix, the primitive family of ADR 0001 (decision 6), has no combobox. So the `<Combobox>` brick is built on **Ariakit**'s Combobox. It brings a list drawn above the page and placed next to the field, which flips above it, plus free text, groups and multi-pick. Ariakit is a **second primitive family, on purpose, with one job**: Ariakit for comboboxes, Radix for `<Select>`, `<Panel>` and the rest. Neither replaces the other, and Ariakit is imported only inside the brick.

## Considered options

- **Radix Popover around our own input and list.** It gives the layer and the positioning, but the combobox itself (active option, `aria-activedescendant`, the keys, groups) would stay hand-written, which is exactly the code being removed.
- **cmdk.** A command palette (a filtered list inside a dialog), not a field with suggestions. It has no free text or multi-pick.
- **Downshift.** Hooks only: the layer, positioning and focus would come from somewhere else, so a third piece would be needed.
- **The native `<datalist>`.** The Catalog form used it before story 19.11. It is the operating system's list, unstyled, with no groups or create row, and works differently on each browser.

## Consequences

- **Escape belongs to the brick.** Ariakit closes the list on Escape but doesn't mark the key as used, so the page's own Escape (#187: back to the Songlist) acted on it too. With an option highlighted, Ariakit also hands the key on to that option as a second event. The brick marks Escape as used in the field's capture phase while its list is open. jsdom doesn't show the second event: Chrome does.
- **A field that holds one picked name is a mode of the brick (#372).** `pickedLabel` / `onSearchChange` instead of `value` / `onValueChange` (Filter by playlist, a Sessions entry): the brick owns what is typed, selects the name whenever it shows it to someone in the field (on entering, on a second press, after a pick, on Escape) and puts it back on leaving and on Escape. Two screens had written it by hand and had already drifted apart. The selection follows the value Ariakit has written in the field, a render after ours; the second press acts on `mousedown`, Chrome putting the caret under the pointer after `click`.
- **jsdom tests need real focus and `act`.** Ariakit opens on a real `focus()`, not on `fireEvent.focus`, and updates its list asynchronously.

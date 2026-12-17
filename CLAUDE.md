# Musician Tools — project conventions

## Naming / vocabulary (UI + code)

Two distinct notions, kept verbally separate so they never blur as the product grows:

- **Songlist** — the user's **personal** collection: the songs they added and practice.
  Verbs: *Add to songlist*, *in your songlist*. This is the existing songs page.
- **Catalog** — the **shared** pool of ready-made, pre-filled songs (future): a source you
  browse and copy *from* into your own songlist.
  Verbs: *Browse catalog*, *Import from catalog*, *Add to my songlist*.

Rules:
- Use **Songlist** for anything personal; never call it "Library" — in mainstream apps
  (Spotify, Steam) "Library" reads as *your own* collection, which would clash with the
  shared Catalog and confuse the two notions.
- Use **Catalog** for the shared pool; it intrinsically reads as "a source you pull from".
- The copy action from Catalog → Songlist is phrased **"Add to my songlist"**.
  A selection bar's action for the ticked rows says **"Add selected to my songlist"** (each row
  already has its own "Add to my songlist"; two buttons of the same name would blur, #363); in a
  narrow bar (a phone) it reads **"Add selected"**, its accessible name unchanged.
- Keep these exact words in user-facing strings, comments, and identifiers.

## Artist before title

Wherever a song shows both, the **artist comes before the title** (#229):
- Lists, tables, cards: the `<SongName>` brick — artist above, title below and emphasized.
- Sentences (messages, confirmations, tooltips): `songLabel()` → `The Breeders — Cannonball`.
- Compact one-line rows in a mixed list (playlist songs, session entries, day plays, picker
  options): `Artist — Title` on one line, not the two-line brick.
- Forms: the Artist field before the Title field.
- Tables with separate columns: `Artist` before `Title`; the default sort doesn't change.

## Design tokens

No hard-coded colour or spacing: use the tokens and the bricks (ADR `docs/adr/0001-design-tokens-native-css.md`).
- Colours: semantic utilities (`bg-surface-raised`, `text-text-muted`, `border-border`, `bg-accent`…). Never a raw palette shade, a hex value or a `dark:` colour; light and dark come with the token.
- Spacing by intent: `inside-*` (padding in a component), `between-*` (gap between its elements), `section` and `gutter` (page layout).
- Cards, sections, section titles, fields, drop-down menus and panels come from their bricks, never a hand-rolled recipe (a styled `<label>` or an error line is `<Field>` / `<FieldError>`; a small title is `<SectionTitle size="sm">`; a menu is `<Select>`, never a native `<select>`; a list you type to filter is `<Combobox>`, the only place Ariakit is imported (ADR 0002, guard `comboboxDrift.test.ts`); a panel opened by a button is `<Panel>`, never a hand-written outside-press listener). A Radix primitive goes inside a brick only for a real behaviour gain (ADR 0001, decision 6).
- Buttons come in two heights (#287): normal (`btn-primary` / `btn-secondary` / `btn-danger`) is a field's height, for the actions of a form, a page, a dialog, a panel or a banner; small (`btn-sm`) only for a button repeated in a list (a row, a card in a list, a table row, a Songlist sidebar module). Never a height or block padding written on a `btn-*`. A button with only an icon or a glyph is a 36 px round from `iconButton.ts`: quiet inside a row (`<CloseButton>`, the ⋮⋮ handle), raised when it stands alone as a control (the header's buttons, the sidebar's » / «).
- Closed scales: radius `sm`, `md`, `lg`, `full` (and `cell`, a heatmap day); shadow `raised`, `overlay`, `rest`, `control`, `action`, `action-danger`; type `xs`…`3xl` (and `2xs`) in `normal`, `medium`, `semibold`. A bare `rounded` / `shadow`, `rounded-xl`, `shadow-lg`, `font-bold` or `text-4xl` is refused.
- No arbitrary value (`min-h-[44px]`, `text-[10px]`, `w-(--x)`): a legitimate one becomes a named theme entry in `tokens.css` (`min-h-tap-target`, `max-h-table-pane`, `w-dialog-sm`, `text-2xs`…). Sizes may use Tailwind's spacing base (`w-4`, `h-10`, `max-w-xs`).
- Enforced (#278): Tailwind's default palette is removed from the theme (`bg-gray-700` generates nothing, `tailwindTheme.test.ts`), and the app-wide guard `zoneDrift.test.ts` refuses `dark:`, raw palette colours, default-scale padding/margin/gap and arbitrary values in every source file.

## Agent skills

### Workflow

Scoping, branching, review, PRs, releases and WhatsApp announcements: read `docs/agents/workflow.md` before starting any of them. Every push to `main` deploys to production.

### Issue tracker

Issues live in GitHub Issues (northwood-dev/musician-tools), via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

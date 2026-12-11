# 0001 — Design tokens in native CSS, Tailwind 4 as a reader

- **Status:** accepted, 2026-12-11 (#267)
- **Context:** the #141 pass unified buttons, fields, notices and dialogs, but nothing sat underneath them. In December 2026 the app had 80 distinct spacing values, 61 raw palette shades, 515 `dark:` utilities and no CSS custom property. Every page composed its cards, section titles and spacing by hand. The references studied were the France Télévisions front (Galaxie tokens) and The Wisher (shadcn-style semantic colours).

## Decision

1. **Tokens are native CSS custom properties in one hand-written file** (`src/styles/tokens.css`).
   - There is no Figma or Style Dictionary / Terrazzo pipeline: there are no mock-ups to generate from.
   - Storybook's "Tokens" page is the living documentation.
2. **Two tiers.**
   - A **private palette** of raw colours (`--palette-*`). No other file reads it.
   - **Public semantic tokens**: surfaces, text, borders, accent, statuses. They are the only names components and Tailwind see.
   - A restyle changes palette and token values, not components.
3. **Light and dark are given once per colour, with `light-dark()`.**
   - The `.dark` class sets `color-scheme`, so the user's saved choice and the system preference keep working.
   - Components don't write `dark:` for colours.
4. **Spacing is named by intent**, as at France Télévisions:
   - `inside-*`: padding within a component;
   - `between-*`: the gap between its elements;
   - `section`: between page sections;
   - `gutter`: the page's side margin.

   `section` and `gutter` change value with the screen at the root, so components need no media query for them. Container queries handle a component's own layout.
5. **Tailwind 4 only reads the tokens.**
   - Its theme maps utilities to them (`bg-surface-raised`, `p-inside-md`, `gap-between-sm`, `px-gutter`).
   - Native CSS (nesting, container queries, `:has()`) is welcome inside bricks.
   - Values that depend on neither theme nor screen (intent spacings, radii, shadows) are declared in Tailwind's theme directly. Tailwind emits each one as a custom property too.
6. **Our own bricks, not shadcn/ui.**
   - We keep the Storybook stories and drift guards we already have.
   - Variants use `cva` and `cn()` (clsx + tailwind-merge).
   - A Radix primitive is added only when a widget needs it.
7. **Raw values can't come back.** Once every zone is migrated (#278):
   - Tailwind's default palette is removed, so `gray-700` doesn't exist; the spacing scale stays for sizes, and a guard keeps `p-5` out of padding, margin and gap (see Consequences);
   - arbitrary `[...]` values are refused;
   - the few legitimate ones become tokens (`tap-target`, the header height).

## Consequences

- **Browser minimum:** Safari 16.4+, Chrome 111+, Firefox 128+, required by Tailwind 4 and `light-dark()`.
- **Migration order** (#267): expand, then migrate zone by zone, then contract. While the migration runs, the old utilities still work; each migrated zone gets a drift guard.
- **The contract (#278):**
  - Tailwind's default palette is removed: the theme resets `--color-*` before the semantic colours, so `gray-700`, `white` or `brand-500` generate nothing. The Tailwind-3 palette copy and the `brand` / `primary` scales left the theme; the raw colours live only in the private palette.
  - A bare `border` takes the `--border` token. In dark mode it used to stay gray-200 (a light line on a dark surface); it is now the token's dark value, gray-700.
  - **The default spacing scale is kept, for sizes.** In Tailwind 4 one `--spacing` base drives padding, margin and gap but also sizes (`w-4`, `h-10`, `size-*`, inset, translate); removing it would break every size. So `p-5` still exists in the CSS, and the app-wide drift guard (`zoneDrift.test.ts`) holds padding, margin and gap to the intent scale instead.
  - Arbitrary values `[...]` (and `name-(--x)`) are refused by the same guard; arbitrary variants (`min-[360px]:`, `has-[…]:`) are not values and stay. The legitimate values became theme entries: `tap-target`, `max-height-table-pane`, `width-dialog-sm` / `-md`, `text-2xs`, `grid-template-columns-short-long-action`.
  - The unused `shadow-card` / `shadow-elevated` theme entries were removed.
  - The radius and shadow scales are closed (code review of #267): the theme resets `--radius-*` and `--shadow-*` before its own steps, so only `rounded-sm` / `-md` / `-lg` / `-full` and `shadow-raised` / `-overlay` generate; `zoneDrift.test.ts` also refuses Tailwind's other radius, shadow, weight (`font-bold`) and size (`text-4xl`+) steps.
- **Look unchanged in phase A:**
  - Token values reproduce today's look, including Tailwind 3's palette.
  - Spacing snaps to the nearest step of the scale, so small shifts are expected and checked with before / after captures.
  - The new look came in phase B.
- **Phase B, the Calm · Airy look (#280):**
  - It was chosen on a prototype running on the real pages (branch `prototype/phase-b-look`). Brutal, Hybrid and three Calm+ variants were tried; the calm, airy direction won.
  - Values only:
    - a slate-blue palette with a plain backdrop;
    - radii 10 / 16 / 24 px, pill buttons, very soft shadows;
    - Airy intent spacings (inside-lg 20 px, inside-xl 32 px, between-md 14 px, between-lg 20 px);
    - the system font (no web font).
  - Two brick changes:
    - `Card tone="nested"`, for a card inside a card: one step above its parent (lighter in dark, lifted by a clear edge and a small shadow in light);
    - active filter chips in four pastels, each chosen from the filter's value by a stable hash.
  - The brand mark stays a rounded square (`rounded-sm`).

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
   - Tailwind's default palette and spacing scale are removed, so `gray-700` or `p-5` don't exist;
   - arbitrary `[...]` values are refused;
   - the few legitimate ones become tokens (`tap-target`, the header height).

## Consequences

- **Browser minimum:** Safari 16.4+, Chrome 111+, Firefox 128+, required by Tailwind 4 and `light-dark()`.
- **Migration order** (#267): expand, then migrate zone by zone, then contract. While the migration runs, the old utilities still work; each migrated zone gets a drift guard.
- **Look unchanged in phase A:**
  - Token values reproduce today's look, including Tailwind 3's palette.
  - Spacing snaps to the nearest step of the scale, so small shifts are expected and checked with before / after captures.
  - The new look (phase B) is a later decision.

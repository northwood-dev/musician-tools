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
6. **Our own bricks, not shadcn/ui; a Radix primitive inside a brick when it brings a real behaviour gain** (#308).
   - We keep the Storybook stories and drift guards we already have, and each brick keeps its name: Radix replaces its inner mechanics, styled with our tokens; its interface follows the behaviour (`<Panel>` now owns its button and open state, #314). Radix is imported only inside the bricks (a guard checks it for Popover). shadcn/ui's copied components bring their own token names (`bg-background`, `border-input`…), which the guards refuse.
   - Variants use `cva` and `cn()` (clsx + tailwind-merge).
   - A brick moves to Radix only for a real gain: focus, Escape and outside press, positioning, screen readers, a known bug. Each migration costs tests, so a simple brick without trouble stays as it is.
   - **On Radix:** `<Select>` (Radix Select, #293) and `<Panel>` (Radix Popover, #308: the bulk-action panels, "+ Add filter", "Add to collection", the header's account menu), with its sheet form `<PanelSheet>` for a panel hanging from a whole bar (the header's mobile menu ☰).
   - **On Ariakit, not Radix:** `<Combobox>`, the type-to-filter lists. Radix has no combobox (ADR 0002, #313).
   - **Native or hand-written, on purpose:**
     - `<Dialog>`: the native `<dialog>`, whose top layer and focus trap are the browser's (#203, #205);
     - `<Tabs>`: hand-written keyboard, tested;
     - `<Disclosure>`: a plain toggle;
     - Toast / Notice / LiveNotice: always-mounted live regions (#225), unlike Radix Toast's provider model;
     - tooltips: native `title=`, since Radix Tooltip doesn't work on touch.

     The type-to-filter lists have no Radix primitive (#313).
   - **The way back to native**, one brick at a time and with no screen change, since everything goes through the bricks:
     - `<Select>` → `appearance: base-select` once Firefox ships it;
     - `<Panel>` → the native Popover API + CSS anchor positioning once anchor positioning is complete in every browser (Baseline since January 2026, still partial in Safari 26 and some Firefox releases).

     Watch caniuse ("appearance: base-select", "CSS Anchor Positioning").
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
  - The radius and shadow scales are closed (code review of #267): the theme resets `--radius-*` and `--shadow-*` before its own steps, so only `rounded-sm` / `-md` / `-lg` / `-full` and `shadow-raised` / `-overlay` generate (phase B adds named steps, below); `zoneDrift.test.ts` also refuses Tailwind's other radius, shadow, weight (`font-bold`) and size (`text-4xl`+) steps.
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
    - active filter chips in four pastels, each chosen from the filter's value by a stable hash (the raw value, so a key or a mode has the same pastel on the Songlist and the Catalog).
  - Decided while reviewing the look on the real pages (#285):
    - **Superposition:** what rests on a surface is above it, in both themes: lighter in dark, lifted by an edge and a shadow in light. Fields are raised too (`surface-field`, `border-field`), not wells; `surface-sunken` is gone. Coloured fills (buttons, chips) are exempt. Flat frames (an edge with no surface) are refused by a guard.
    - **Shadows** widen the closed scale with named steps: `rest` (anything resting flat: a nested card, a field, an off chip, a header icon button), `control` (a secondary button), `action` / `action-danger` (a full button, tinted by its colour). Buttons rise 1 px on hover.
    - **Radii by role:** surfaces and fields `lg`, everything clicked like a button (buttons, icon buttons, chips, tags) `full`, small inner items `sm`; a heatmap day has its own `cell` step (3 px) so it stays a square. Rounded things pad their sides with `inside-lg`; a field has its own block padding (`field-block`).
    - **Drawn controls:** drop-down menus are the `<Select>` brick (#293, below), the checkbox and the radio are drawn on the tokens (the tick is a mask painted in `text-on-accent-control`, one rule for both themes). The list under a field is one surface, `listbox-surface`, shared by the `<Select>` and `<Combobox>` bricks (#313).
    - **The way back** is a small link above the page title (`<Page back>`: "← Songlist"), not a sticky bar; the save status and Publish sit on the title's right. Losing the sticky bar was accepted.
    - **Readable text:** text, muted and subtle text read at AA (4.5:1) on cards and nested cards in both themes (a test computes it); subtle text in dark is its own shade for that.
  - The brand mark is a **circle** (#292), from one `<BrandMark>` brick (four sizes), to match the rounder look; the tab icon (`favicon.svg`) is round too. The iPhone home-screen icon alone stays a full square, because iOS rounds it itself (`npm run icons` generates both from the SVG).
- **Drop-down menus (#293):** every menu is the `<Select>` brick, the Radix primitive (`@radix-ui/react-select`) styled with the tokens: the native `<select>`'s list was the operating system's menu and ignored the look, and `appearance: base-select` was ruled out (no Firefox yet). The list opens under the field at its width (`w-trigger`, read inline from Radix's measure); options are roomy pills (`min-h-tap-target`), the chosen one `bg-selected`, no tick. `""` stays the screens' "no value": a real empty choice is `emptyLabel` ("All keys"), an optional field is cleared with `clearLabel` ("No key"). A guard (`selectDrift`) refuses a native `<select>`.
- **Text areas (#286):** a text area grows with its content (`field-sizing: content`, native, Baseline June 2026) between 2 and 10 lines, then scrolls; no resize grip, which sat outside the rounded corner. The limits are lines (`lh`) plus the field's block padding and border, so they follow the field and its text size. An older browser keeps the minimum and scrolls.
- **Button heights (#287):** a normal button is a field's height by construction: the field's block padding (`field-block`) and a 1 px transparent border, like `input-base`, so a button beside a field lines up and follows it. The small size has its own block padding (`button-sm-block`, 36 px) and is kept for buttons repeated in a list. Icon buttons are 36 px. Guards pin the recipes and refuse a height written at a call site.

# Visual system

How Charm Studio looks, and the rules that keep every screen the same (roadmap W-15, with the restyle half of W-11). What the app shows and how it speaks is in [FRIENDLY_UI](FRIENDLY_UI.md), which wins where the two disagree. The aim is one app: the model comes first, controls are small and aligned, and nothing is a card inside a card.

## Where it lives

| File | Holds |
|---|---|
| `apps/web/src/workspace.css` | All tokens, for the light and dark themes; the compact shell and the 2D artwork view |
| `apps/web/src/styles.css` | Document defaults and the structure of the shell: bars, panels, object list, 3D view, status bar |
| `apps/web/src/ui/visual.css` | Component styles: buttons, fields, sections, messages, dialogs, pages, lists, sketch editor, properties panel |

They load in the order `styles.css`, `workspace.css`, `visual.css`. `ui/visual.test.ts` fails when a colour is written outside a token, a token is used but not defined, or a colour token has no dark value.

## Tokens

**Type.** Segoe UI Variable, system fallback. Weight 400 for text, 500 for controls, 600 for headings and values. Headings are in sentence case, never capitals.

| Token | Size | Used for |
|---|---|---|
| `--fs-xs` | 12 px | Status bar, units, shape names, shortcut keys |
| `--fs-sm` | 13 px | Labels, controls, hints, tables, section headings |
| `--fs-md` | 14 px | Body text, panel titles, part sizes |
| `--fs-lg` | 18 px | Page and dialog titles |
| `--fs-xl` | 26 px | Welcome and page headlines |

The text box and font samples on the text page are larger on purpose: they show the lettering.

**Spacing.** `--sp-1` to `--sp-5`: 4, 8, 12, 16, 24 px. Gaps inside a control group are 4 to 8, panel padding is 12, page padding is 16, and columns are 24 apart.

**Shape and depth.** Radius 8 px (`--radius-sm`) for controls and 12 px (`--radius`) for panels, previews and dialogs. There are three levels of depth: flat with a 1 px `--border` (everything docked), `--shadow-float` (chips and panels over the 3D view) and `--shadow-pop` (menus, dialogs, messages). There are no gradients except the brand mark.

**Controls.** One height, `--ctl-h` 32 px, for buttons, dropdowns, text boxes and number fields. Small buttons in lists are `--ctl-h-sm` 26 px. The main action of a page may use `--ctl-h-lg` 44 px.

**Menus.** One component, `ui/ContextMenu.tsx`: `MenuButton` for a menu under a button, `showMenu` for a right-click. Rows are 36 px with an 18 px picture, the name, an optional few words under it and the key on the right. A choice that cannot be used gives its reason in `why`. Related choices go in a submenu, three-way choices and colours in a row. Entries that several menus offer live in `ui/partMenus.tsx`, so a tool keeps one name and one picture.

**Icons.** lucide only, stroke `--icon-stroke` 1.75. `--icon-sm` 14 px inside a button or row, `--icon-md` 16 px in tabs and menus, `--icon-lg` 18 px in the top bar, tool rail and page titles. The stylesheet sets the size from where the icon sits. Primitive shapes keep their own drawn icons (`ui/icons.tsx`).

**Colour.** Neutral surfaces and one accent: blue in the light theme, green on neutral near-black in the dark one (owner, 2026-12-28). The 3D views take their ground and accent from `packages/render/src/themeColours.ts`.

| Group | Tokens |
|---|---|
| Surfaces | `--bg` (behind previews), `--panel`, `--panel-2`, `--field`, `--canvas`, `--overlay`, `--scrim` |
| Lines and text | `--border`, `--border-strong`, `--text`, `--text-2`, `--text-3` |
| Accent | `--accent`, `--accent-hover`, `--accent-2` (tint), `--accent-ring`, `--on-accent`; `--chosen-bg` (a chosen row of filaments) |
| Messages | `--info` and `--info-*` (blue in both themes), `--warn-*`, `--error-*`, `--ok`. Each comes with its own sign, never color alone |
| Artwork | `--art`, `--art-off`, `--art-outline`, `--guide`, `--grid`; `--ink`, `--ink-added`, `--ink-thin`, `--ink-gap` for the import check |
| Cookie | `--cookie-lip`, `--cookie-wall`, `--cookie-dough`, `--cookie-line`: the same in both themes, because they stand for dough and plastic |

A canvas reads the same tokens with `getComputedStyle` and lists `useShownTheme()` as an effect dependency, so it repaints when the theme changes.

## States

| State | Look |
|---|---|
| Hover | `--hover` background, or a `--text-3` border on fields. Text colour does not change |
| Active (pressed) | `--border` background |
| Selected, or tool on | `--accent-2` background with `--accent` text or border |
| Keyboard focus | 2 px `--accent` outline; fields use an accent border and `--accent-ring` |
| Disabled | 50 % opacity, no hover |
| Warning, error | `--warn-bg` / `--error-bg` with the matching text colour. A field in error also has an `--error` border and its message underneath |

## Components

- **Button** (`.btn`): a white or panel surface with a strong border. `.btn-primary` is the one main action of a page, dialog or card. A toggle uses `.on` or `aria-pressed`.
- **Field** (`.field`): label left, control right, unit inside the control (`mm`, `°`). The container sets `--field-w`, so all controls in a column line up.
- **Segmented control and tabs** (`.segmented`): one choice out of two to five. Page tabs (`.studio-tabs`) sit in the page header.
- **Section** (`.section`, `Section.tsx`): a heading over a thin line. Foldable sections show their value when folded. `.disclosure` gives `<details>` the same look.
- **Message** (`.issue`, `.alert`): a tinted row, no border. A toast has a coloured left edge and appears above the page footer and the print strip.
- **List row** (`.list-row`), **facts** (`.facts`), **table** (`.plan-table`): separated by lines, not boxes.
- **Chip** (`.plate-chip`): a control that floats over the 3D view.

## Layouts

- **Page** (`.modal-backdrop.page > .modal`): start, picture, text, export and printing. It fills the area under the bars with a 40 px header (icon, title, tabs, close), the content, and a 44 px action bar at the bottom with the primary action on the right.
  - Work pages (`.import-body`, `.studio-body`): the preview fills the left side and the settings are a 360 px column on the right, where the properties panel is in the workspace. Each side scrolls by itself.
  - Settings pages (`.printing-grid`, `.page-narrow`): plain columns, at most 1080 or 720 px wide. Printing has no action bar because its changes apply at once.
- **Dialog** (`.modal`): sketch, loft, sweep, help and recovery. The same header and action bar over a dimmed workspace.
- **Properties panel**: title, name, the part's size and actions, then sections. Nothing in it is boxed except fields.

Below 860 px wide, two columns become one.

## Audit: what was found and changed (2026-12-15)

Checked in both themes at 1280 × 800 and 1024 × 768. Screenshots of each screen before and after are in [w15](w15/).

| Screen | Before | Now |
|---|---|---|
| Picture page | The outline preview was dark ink on a dark canvas in the dark theme, close to invisible | Drawn with `--ink`; repaints on a theme change |
| Text page | The text box showed one clipped line | Three lines |
| All pages | Dropdowns 19 px high next to 26 px fields, names cut off | One height; a wider, aligned control column |
| Shape page | The preview was larger than the screen and the action bar covered it | Fits the space; the action bar is docked |
| Export (geometry only), Recover | No header, no padding above the title | Standard header and action bar |
| Printing | The name box and Save broke over three lines; boxed strategies and plans | One row; lists separated by lines |
| Sketch, loft, sweep | Light drawing surface in the dark theme, a second blue, constraints hidden behind the footer | On tokens; the constraint buttons are visible at both sizes |
| Properties panel | A card inside the panel, headings in capitals, an unstyled assistant box | Flat sections, one fold style |
| Messages | Four solid colours, covering the print strip | One neutral style with a coloured edge, above the strip |
| Measure, detail level, photorealistic | Three different panel styles | One |

## Not covered

- The 2D artwork view and the Add panel keep their W-01 styles, which already use the tokens; they were being changed in parallel work.
- `SceneTree.tsx` has one literal grey for hole icons.
- Browsers other than Chrome were not checked.

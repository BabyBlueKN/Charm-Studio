## Changelog

### 2026-12-15 — Properties, parts and artwork for everyone (W-16c)

Before and after pictures: `docs/design/w16/properties/`.

- **Properties panel, both modes:** every section is a tinted card with its own colour, icon and large title. Labels and number boxes are larger, the main sizes have a slider, and on/off settings are switches. A subject keeps its colour everywhere; the icon and the title always say the same thing. Selecting a part or a piece opens the panel, at its top.
- **Simple mode** shows what is selected with its picture, then Picture, Size, Parts in this set, Colour and (for a stamp) More options. A setting that was changed in all tools is named in one line. With nothing selected the panel lists the parts and the likely next steps.
- **Colour:** ready-made colours, colours used lately, a picker, and the exact code (`#RRGGBB`, `RRGGBB` or `#RGB`) with a Copy button. A wrong code is refused with a plain message and the colour stays. Each change, a drag in the picker included, is one undo step. Parts with different colours say "Several colours".
- **Number boxes** take percentages of the present value as well as sums: `120%`, `100% + 2`.
- **Parts list, simple mode:** pictures of the parts and pieces, a clear selected row, and labelled Hide, Lock and Name.
- **Add panel, simple mode:** cookies first with large pictures, then shapes, words and pictures for the stamp. Basic solids are in all tools.
- **2D artwork view, simple mode:** labelled Add, Line up, Show all and Done; short right-click menus in plain words.
- **Notes about a part** are short sentences with a button that puts it right where there is one. The engine's own sentence and numbers are under "Details"; none was removed.
- **Fixed:** a right click on the very edge of a piece or on a thin line opened the menu for empty space, because the menu event is rounded to whole pixels. The menu now belongs to what was pressed.
- **Fixed:** in the split view at 1024 px the artwork bar could scroll out of sight.

No value, default or manufacturing setting depends on the mode.

## Test results

### 2026-12-15 · W-16c properties (branch `claude/w16c-properties-a59709`)

- New `e2e/simple-properties.spec.ts` at 1024 × 768: a first-time user selects a stamp, changes its size (typed, percentage, slider), colour and parts, adds, moves and deletes a shape and undoes it, in both themes. It checks every visible word, tooltip and label in these panels against the "Do not say" list, that nothing is cut off, and axe WCAG A and AA. The section cards are checked the same way in all tools, both themes.
- New unit tests: `partNotices`, `simpleParts`, `colour`; percentages in `expr`.
- Typecheck, lint and build pass.
- Vitest: 688 passed, 5 skipped, 1 failed in the full run: `cutter.test.ts` "any gap between two pieces", whose limit is 120 s, on a computer busy with other work. Run again on its own afterwards: 16 of 16 passed. No kernel code changed.
- Chrome: 94 passed, 14 skipped, 2 failed. Both failures come from the larger controls of the W-16 foundation and belong to other items: `visual.spec.ts:83` (top bar, W-16a) and `import.spec.ts:151` (picture import, W-16b).
- `menu.spec.ts:184`, which failed on the foundation, passes without a change to the test. `visual.spec.ts` now expects the 32 px control height of the foundation.
- Looked at in both themes at 1366 × 768 and 1024 × 768. Other browsers and touch were not checked.

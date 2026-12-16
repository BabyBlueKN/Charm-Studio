## Changelog

### 2026-12-15 — Inches, lining pieces up, and a flat 3D view

- **Millimetres or inches.** Settings → Look → "Sizes in" chooses how sizes are shown and typed; the bar at the bottom shows and switches it too in the full view. Designs and files stay in millimetres, and switching or leaving a box unchanged changes nothing. Millimetres stay the default. Printer, nozzle and layer sizes, and the pages for saving, are still in millimetres.
- **Line pieces up.** Choose two or more pieces of a picture in the parts list to line up their sides or middles, or three or more to make the gaps between them equal. Locked pieces stay and the others line up with them; the letters of a word move together; each is one undo step.
- **Flat view.** A "Flat" button under the view cube draws the 3D view without perspective, so equal sizes look equal. Settings → Look, or a right click on the cube, moves the cube to another corner. Both are remembered.
- A number box whose size was already outside its limits no longer shows an error when it is left unchanged.

## Test results

### 2026-12-15 · Screen leftovers: units, lining up, flat view (branch `claude/screen-leftovers-dc96da`)

- Unit: `units.test.ts` (conversion both ways, steps, limits that are themselves accepted, sizes inside sentences), `designOps.test.ts` (sides, middles, equal gaps, locked pieces, groups), `flatView.test.ts` (same size with and without perspective), and the new choices in the workspace, layout and settings-file tests.
- `apps/web/e2e/screen-leftovers.spec.ts` (Chrome, 1024 × 768, first-time user, light and dark, the goat): design byte for byte the same after switching to inches and retyping the shown size; 3 in is 76.2 mm in one undo step; lining up, one undo, a locked piece; the flat view with zoom, cube and picking; all four corners; remembered after a reload; no accessibility violations in the new parts.
- The same file checks the text and names pages in inches and the switch in the bar at the bottom. Whole browser suite on the merged branch: 169 passed, 15 skipped (the speed and assistant tests, off by default).
- Found and fixed by it: without any CSS perspective Chrome gave a click on the cube's top to the box behind it.

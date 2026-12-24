## Changelog

### 2026-12-24 - The 3D Editor is for 3D models, and looks like that (W-73)

- **Slim tools.** One column, 52 px wide instead of 160. Add, Open, Move, Rotate, Resize, Delete, Box, Cylinder, Ball, Cone, Text, Sketch and Measure are pressed at once; Combine, Mirror and copies, Edges and walls, and Arrange open beside the column, with a name under every tool. Pointing at a tool, or going to it by key, shows its name and key at once. No scrolling at 1440 x 900 and 1280 x 720.
- **"Show names"** at the foot of the tools, and "Names beside the tools" in Settings, bring back the wider groups. Their order, what is hidden and what is folded stay as they were stored.
- **Open a 3D file** (STL, OBJ, GLB, 3MF, STEP) is the main button of an empty design, the second tool, the first entry of Create and in the empty object list. A file can be dropped anywhere in the tab, saved designs too; while it is held over the window the app says so. A file the tab cannot use is refused in words.
- **An empty design** shows the plate, that button, the basic shapes, Text and Sketch. A shape pressed there stands on the plate at once.
- **No cookie cutter steps** in this tab, unless they are switched on in View, Layouts. The earlier "on" was the default of everyone and is not read any more, in saved layouts and settings files too. Their button in the top bar is gone. The Cookie Cutter tab keeps its steps.
- **2D and Split only with a stamp.** Without one the tab shows 3D, whatever was chosen before, and the key for the 2D view says why there is none. With several stamps and none chosen, the 2D view offers each by name.
- **One column** for the object list and the properties, the same panel as in the Cookie Cutter: the list on top, small, the properties below. The line between them is dragged or moved with the arrow keys and remembered; a double click sets it back. The panel has a place of its own and no longer covers the model. The list and the properties can still be hidden, each by itself; with the list hidden the properties lie over the edge of the view.
- In the properties, the unit of Position is in its heading so that long numbers fit, sliders use the whole row, and the kind of a part is not repeated when its name says it.
- **Create** begins with the 3D ways and ends with one entry for a cookie cutter. "Measured (exact B-rep)" is "Measured", with the explanation behind "?".
- In the narrowest window the bar over the picture stays on one row (signs for Add and Line up), so the size of the Eraser no longer goes under the tools.

## Test results

### 2026-12-24 - The 3D Editor is for 3D models (W-73, branch `claude/editor-tab`)

Windows, Chrome, development server, one worker, computer busy with other work.

- `e2e/editor-tab.spec.ts`, 7 tests: the tools fit without scrolling at 1440 x 900 and 1280 x 720, every tool is reached with the mouse and by key, the empty design, opening and dropping a file, a refused file, no steps, 3D without a stamp, names shown, the one column (drag, keys, a reload, each half hidden, long numbers), both themes and wide letters.
- The tests that use this tab, run in portions and all passing in the end: `tabs`, `flow`, `shortcuts`, `visual`, `menu`, `app`, `artwork`, `cookie`, `text`, `import`, `sketch`, `handles`, `snapping`, `detail`, `render`, `hardening`, `inspector`, `viewport-edit`, `piece-view`, `a11y`, `open-shapes`, `open-step`, `print-check`, `printing` and others; and the Cookie Cutter's own (`carry`, `designs`, `draw-*`, `workspaces`, `simple-*`, `panel-heights`, `small-windows`, `keyboard`, `lessons`, `first-set`, `settings`).
- Two tests failed at first because they held the earlier rule, and were changed: the first entry of Create (`menu`), and a 2D view without a stamp (`artwork`, now with a stamp).
- After the one column and the merge of main, once more: `editor-tab`, `inspector`, `shortcuts`, `tabs`, `flow`, `menu`, `artwork`, `workspaces`, `panel-heights`, `simple-properties`, `help-mark`, `visual`, `a11y`, `a11y-flow`, `handles`, `assistant`, `small-windows` and `app`: 115 of 121 passed, 5 skipped as before. One failed for a reason: the word on the folded list button did not fit with large letters (`small-windows`); the button now grows with them, and that file passes.
- Unit tests of `state` and `ui` in `apps/web/src`: 421 passed. Type check and lint of the changed files pass.
- NOT RUN: the 3D Splitter's and the phone's browser tests (nothing there was changed), the four assistant tests that need the built preview, Safari and Firefox, a real file dragged from Windows (the drop is made by the test).

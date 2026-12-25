## Changelog

### 2026-12-24 - The size of an opened 3D file (W-73)

- **The size is asked before opening** when the file has no unit (STL, OBJ), when its size cannot be right, or when it is larger than the plate. The height is filled in by the rule of the 3D Splitter (the size in the file when it can be right, otherwise 150 mm), with the size in the file beside it. A sheet or sign, too low to go by its height, now goes by its longest side, in the 3D Splitter too. The buttons for millimetres, inches, centimetres and metres stay, without a guess of their own.
- **3MF and STEP files keep their true size**, with a notice when they are larger than the plate.
- **Dimensions of an opened model**: X, Y and Z beside the other properties, proportions kept unless that is switched off, and the Resize handles. Each change is one step back. The size is kept in the points of the model, so its colours, export, saving and opening again follow; the format of saved designs is unchanged.
- **Filaments suggested for the colours of a file**: PLA from My filaments when one is near, then PLA of any brand, then another material of one's own, then any. Only when nothing is near: the nearest PLA.
- The heading of a chosen part stays on one line; a long name is shortened and shown in full as its tip.

## Test results

### 2026-12-24 - The size of an opened 3D file (W-73, branch `claude/editor-size`)

Windows, Chrome, development server, one worker.

- `e2e/mesh-size.spec.ts`, 3 tests: a GLB of 2 m opens at 150 mm or at the height that is typed, also when Open is pressed straight after typing; sizes by number to 0.001 mm, one step back each, one side alone, a size of 0 refused; colours, export, saving and opening again; the heading on one line; the Resize handle with and without proportions; a 3MF and a STEP file larger than the plate keep their size.
- `editor-tab`, `inspector`, `mesh-paint`, `my-filaments`, `open-model-file`, `open-shapes`, `open-step`, `print-check`, `simple-properties` and `snapping` pass. `open-shapes` and `print-check` were changed: they looked for the words of the earlier guess, and a file of 2 units now opens at 150 mm until its unit is chosen.
- Two real figures (394,000 and 184,000 triangles) opened at 150 mm, changed to 87.65 mm and back; one real STL was read at its own size.
- Unit tests of `packages/document` and `apps/web/src`: 1355 passed, 4 skipped. Type check and lint of the changed files pass.
- NOT RUN: the 3D Splitter's browser tests (its first size of low, flat files changed; unit tests cover the rule), the phone's, Safari and Firefox. No printing program was used.

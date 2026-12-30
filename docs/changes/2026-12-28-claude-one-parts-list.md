## Changelog

### 2026-12-28 - One Undo for all tiles of 3D Imagine, and more in the list of parts (W-82, second part)

- Undo and Redo take back the last step, whichever tile it was made in, and the open tile stays open.
- A part deleted in Edit is deleted in the split too. The app no longer asks about it.
- Each part in the list of Edit has a color and a delete button. Several chosen parts can be grouped or deleted under the list.
- The app still asks before a split would be lost, and says that its cuts and connectors go. A split that was kept is not touched by Undo of what was done in Edit.
- Going to Edit and back no longer ends Undo for what was done before, and Redo also brings back a change made in Edit after a cut.
- Closing the only design in Edit closes its 3D model too.
- Choosing a layout folds the whole View menu, so that it no longer lies over the list of parts.
- Undo past a change made in Edit, then Redo: the cuts made after that change come back too.
- The top bar is the same in every tile: New, My designs, Save, Undo, Redo, Export and Help stay where they are. The view cube stays in its place too.
- Save the parts is in Export. Create is gone from this bar: Add, Open, the shapes, Text and Sketch are in the tools of Edit. A 3D file is put into the open design with Add, "A 3D file".
- Split it for me stands once in the tile Split, with its settings and its plan under it.

## Test results

### 2026-12-28 - One Undo for all tiles, and the list of parts (W-82, second part)

- Type check and lint: clean.
- Unit tests of `packages/document`, `state` and `ui`: 920 passed on the final code, and the four slow ones about a plan of parts passed in a run of their own (at two jobs at once on a busy computer one of them can run out of its 240 s).
- Browser tests, Chrome: `one-undo` (5, new), `shared-model`, `shared-safe`, `paint-filaments` (36 together), and `editor-tab`, `workspaces`, `menu`, `sketch`, `one-editor`, `a11y` (49 together): passed. The whole suite: on GitHub.
- The one top bar: `one-bar` (3, new: the bar, the tiles and the view cube measured in every tile at 1366, 1920 and 1024 px, and the size of a part in Edit against the list of parts), with `editor-tab`, `lessons`, `smoke`, `text`, `inspector`, `printing` and `ready` 43 together: passed; before that `flow`, `keyboard` and `menu` 14 passed.
- After a further review: `oneUndoWalk.test.ts` (10, new) goes random ways between Edit and Split and compares every state with Undo and Redo. Of 200 such ways 189 came back right and 9 found nothing to cut. In 2, both with hidden parts, a hidden part was in the tile Split once and not the other time (see the limits in `ONE_3D_EDITOR.md`). `oneUndo.test.ts` has three more cases.
- After a review: `oneUndo.test.ts` (5, new): Undo and Redo with a split that was kept, past a shape added and past a size given in Edit, and after a new step. Passed. In the browser one of these is in `one-undo` (on GitHub).
- A fault the tests found, now fixed: Undo went over a size that was set before the first cut.

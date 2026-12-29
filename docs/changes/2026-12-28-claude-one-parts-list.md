## Changelog

### 2026-12-28 - One Undo for all tiles of 3D Imagine, and more in the list of parts (W-82, second part)

- Undo and Redo take back the last step, whichever tile it was made in, and the open tile stays open.
- A part deleted in Edit is deleted in the split too. The app no longer asks about it.
- Each part in the list of Edit has a color and a delete button. Several chosen parts can be grouped or deleted under the list.
- The app still asks before a split would be lost.

## Test results

### 2026-12-28 - One Undo for all tiles, and the list of parts (W-82, second part)

- Type check and lint: clean.
- Unit tests of `packages/document`, `state` and `ui`: 920 passed on the final code, and the four slow ones about a plan of parts passed in a run of their own (at two jobs at once on a busy computer one of them can run out of its 240 s).
- Browser tests, Chrome: `one-undo` (5, new), `shared-model`, `shared-safe`, `paint-filaments` (36 together), and `editor-tab`, `workspaces`, `menu`, `sketch`, `one-editor`, `a11y` (49 together): passed. The whole suite: on GitHub.
- A fault the tests found, now fixed: Undo went over a size that was set before the first cut.

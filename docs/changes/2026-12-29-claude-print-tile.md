## Changelog

### 2026-12-29 - Print is a tile, not a tab (W-82, third part)

- The tab Print is gone. The whole Print page is now the last tile of 3D Imagine and the last step of the Cookie Cutter. Everything in it is as it was.
- The open designs stay in sight on the Print page: a click prints another one.
- For a 3D model the tile has two halves at the top right: Plates, which is the Print page, and Parts, to check the parts, turn them, and see what to buy.
- Undo and Redo on the Print page take back the last step, whichever tile it was made in.
- From the inventory the way back leads to Print when that was open before.
- A joint that is chosen, or a split that is begun, no longer takes over from the tile that was pressed on the way back from Edit or Print.

## Test results

### 2026-12-29 - Print is a tile, not a tab (W-82, third part)

- Type check, lint and change notes: clean. `uiMode.test.ts` 4 passed; `oneUndo.test.ts`, one new case for Undo on the Print page: passed.
- Browser tests: `print-tile.spec.ts` (3, new), and every test that used the tab now goes through the tile or the step. They run on GitHub.

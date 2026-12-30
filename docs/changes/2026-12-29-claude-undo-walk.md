## Changelog

### 2026-12-29 - Undo in the 3D workspace: what a second reading found (W-82)

- A change in another design no longer ends Redo for the model you were working on.
- Undo in Cookie Cutter never takes back a cut of a 3D model that is not on screen.
- A new height or a turn in Prepare is a step of its own: Undo puts the old size back, Redo the new one, also after cuts.
- Close the others closes the 3D models of those designs too, as closing them one by one does.
- From Cookie Cutter or another design to Split, the model comes with what was last done to it in Edit.
- Undo in Edit says when the cuts before it can be taken back in Split.
- When you go to Split with another design, its model takes the place of the one that was open. If that one still had steps for Redo, a line says that they end. Its cuts and everything else stay.

## Test results

### 2026-12-29 - Undo in the 3D workspace, ways drawn by lot (W-82)

`oneUndoFour.test.ts` has the four faults of the second reading (each failed before). `oneUndoMany.test.ts` walks 200 ways drawn by lot over cuts, heights, turns, changes in Edit, other designs, Cookie Cutter, closing, Undo and Redo, and compares what is on view with what was there before. In the test windows each model has a worker of its own now, as in the browser.

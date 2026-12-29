## Changelog

### 2026-12-29 - Moving a seam: what was chosen before stays right

- The line of a seam always goes through the point you drag, and follows an edge only from a point that lies on one. After a straight cut is moved, both parts lie against each other exactly.
- A split that was stopped stays stopped when you move a seam. Continue cuts the rest, and after that the seams can still be moved.
- A part you unlock can have its seam moved again, also when another seam was moved while it was locked.
- At a new height, a seam you moved can be moved again.
- What you set in Print for one part stays with it when it is cut again, also with Undo and Redo.
- A large piece that comes loose when you move the seam of a cut by hand is named "Loose piece", and you are told.
- Split needs a little less room, so that it does not scroll.

## Test results

### 2026-12-29 - Moving a seam: what was chosen before stays right

- `seamAfter.test.ts` (3), with the app's own code and its worker: a plan stopped after two of three parts, a seam moved, the rest cut, another seam moved; a locked part while another seam is moved, then unlocked and its own seam moved, with print settings through Undo and Redo; a cut by hand that comes out in three pieces. All three failed before the repair.
- `newSize.test.ts`: a straight cut whose seam was moved is scaled in the kept plan as it is among the steps.
- `seamDrag.test.ts`: the joint that could not be joined again can be now, because the plan finds larger parts on that ball since parts can be grouped. The test now has the joining refused, so that it does not depend on the figure.
- `panel-heights.spec.ts` measures the panel; the 12 px came out of an empty margin round "Natural parts" and "Every color its own part".
- Not tested in print.

## Changelog

### 2026-12-26: Go over the parts, and only what changed is cut again

- "Go over the parts" after the plan and after the cut: one part at a time, close up, the others faded. Places that may be wrong come first, ten at most, each with one sentence and "Fix", "Fine as it is", "Next".
- Corrections on the plan, at once and with Undo: give or take skin by brush or by click, the whole edge out or in in tenths of a mm, the edge by dots, join with another part or the body, a new part drawn by hand.
- "Find the edge": after a stroke the edge goes to the groove or colour line beside it. Only the stretch that was painted may move, by a quarter of the width of the part at most, and a part never loses more than half by it.
- "Lock this part", and "Plan again, but keep the locked parts".
- After the cut, "Cut again" cuts only the parts that changed. All others stay to the last corner. It is one step to undo, and when a new cut fails the old parts stay, with the reason. It is kept as a new kind of step (`rejoin`); old splits have none and come out as before.
- A click on hair no longer takes the face in it along: a hole inside a clicked area is filled only up to an eighth of the area (it was a quarter). Kept splits hold their finished areas and do not change.

## Test results

### 2026-12-26: Go over the parts (branch claude/adjust-split)

- Unit tests of what was touched (`planFix`, `rejoin`, `planFixJob`, `recut`, `ready`): 54 passed. `recut` cuts a made-up figure, corrects one part, and finds all others the same to the last corner, also after Undo, Redo and when the split is read back. Typecheck clean, lint clean on the changed files.
- Browser test `split-walk.spec.ts` (every tool, Undo and Redo, lock, plan again, cut again, axe in both themes, 768 to 1440 px): 2 passed, before the last three changes (faster corrections and views, "Fix" goes on to the next place, cuts that stay taken out as one). Not run again since.
- A private figure of 400,000 triangles, on a computer busy with other work: the walk opens in 3.6 s; "Fix" 0.9 s, the edge of a part 1.1 s, a brush stroke with "Find the edge" 1.7 s, Undo 0.1 s. The goal of 0.3 s for a stroke is not met.
- The same figure after the cut (859 s for 12 parts): three corrections of 7.5 to 13 s and 3 clicks each. Cut again: a sleeve 151 s, both arms 715 s, with the parts that did not change as they were. An eye could not be put back and all was cut again (1419 s). Measured cause: the library ran out of stack over the films between thousands of nearly equal faces. Changed since (`rejoin.ts`); not yet measured again on that figure. The goal of 30 s is not met: each part takes as long to cut as the first time.
- Whole suites: not run on this branch. Five test files of the web app (`worker`, `worker.sizes`, `worker.claws`, `worker.body`, `worker.shell`) failed on the test computer with the same errors on main without this work.
- Not proven: the plans of the six private figures without corrections (compared by hash) and a second private figure; both runs wait for a free place. Nothing was printed.

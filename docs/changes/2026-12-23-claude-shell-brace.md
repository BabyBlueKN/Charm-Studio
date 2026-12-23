## Changelog

### 2026-12-23 A shell printed standing up, with a brace (CX-58)

Owner, 2026-12-23: "whichever degree that makes it self supported without relying on support. and the brace is to keep it secured". NOT TESTED: nothing has been printed.

- A dome can stand on its edge. How far it leans is searched by one degree, for the way in which it carries itself: finished skin that would fail counts most. The printing program adds no support.
- A brace keeps it steady: a thin triangle with a wide base on the hidden side, joined by a few small necks that break off, and with a flat base in one piece with the first layer of the part. Pins that stick out over it get a thin shelf one empty layer below them.
- The shell of a plan gets the better of two ways, standing with a brace or tilted 45°: the one that leaves less of what shows level or marked. "On the plate" says that it is looking for it meanwhile, then shows two ways at most with their numbers. Splits from before lie as they did.
- It says to keep the supports of the printing program off for this part, and that the lowest edge may come out a little rougher. The project for Bambu Studio has them off for it already; the assembly sheet names the brace.

## Test results

### 2026-12-23 CX-58 standing up, with a brace (branch `claude/shell-brace`)

Windows, Node 26, Chrome. Self-review only. No print.

- New unit tests: `packages/mesh/test/brace.test.ts` (it falls without the brace and stands with it; touches the part at its necks and lowest edge only; prints by itself; carries a pin from one empty layer below; keeps off where told), and in `holds.test.ts` the choice, its words, saving and opening again.
- Browser: `own-support.spec.ts`, light and dark, 1024 x 640, in Verdana: the choice, the files, the check before printing, undo, the project's settings, and opening again.

The shell of a private figure, sliced alone by Bambu Studio on the command line (A1, 0.4 mm, 0.20 mm Standard, PLA Basic):

| Way | Skin flatter than 25°, mm² | Marks on what shows, mm², by our estimate | Filament | Support of the slicer | Time |
|---|---|---|---|---|---|
| standing up, with a brace | 366 | 8 | 73.6 g | none, switched off | 2 h 31 |
| tilted 45°, own support | 958 | 76 | 82.9 g | none | 3 h 18 |

- Read in its layers: every neck and the first layer print, nothing of the brace starts in the air, and both pins lie over their shelves along their whole length. Counted on 60° from upright as rough and 70° as failing. On finished skin above the lowest 10 mm the longest piece of outer line with nothing below it is 2.5 mm with a loose end and 3.7 mm held at both ends.
- What is left: the lowest 5 mm of the rim hang at every lean, as the rim is round; two low walls carry only a narrow line there.
- Two parts of a second figure that could fall over were tried with a brace outside the app, lying in four ways and from every side that has a hidden face: none was found. In most directions their hidden faces have too few places for its necks; in the others that got further, too few necks were left or they would not hold the part. The app goes on saying to leave the slicer's supports on for them.
- Whole unit suites of `packages/mesh`, `packages/defaults` and `packages/bambu3mf`: 778 passed, 8 failed on time limits (seven timeouts, one speed check of 3 s) with several other test runs on the same PC; run again by themselves, with a longer limit given on the command line, all 8 passed. `apps/web/src/split`: 226 passed, 3 skipped as before, with the longer limit too.
- Browser: `own-support.spec.ts` 4 passed; `model-split`, `clean-split`, `magnets` and `small-windows` 68 passed; `split-memory` skipped, as it is without its switch.
- Two private figures went through plan, cut, plate, check, project, STL files and sheet: nothing found in 11 and 9 parts. In the project of the first, supports are off for its shell only.

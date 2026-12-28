## Changelog

### 2026-12-27 - Making rough places smooth no longer changes the shape

- Before a plan, after a cut and in "Smooth and repair", rough places are made smooth by laying new skin across them. Nothing limited how far that skin could lie from the old one, so a knob could lose its tip and a fold could be filled in. Now a place may move only as far as goes with its roughness (3.5 times the roughness of the whole place, as its highest points stand out some 3 times as far, and 0.1 mm more, never over 0.6 mm), measured both ways over all of its old and new skin (`packages/mesh/src/evenOut.ts`, `splitterDefaults.even`). The 0.1 and the 0.6 mm are real, printed mm at the size the model has when it is split: they do not grow with the figure. A place that would move further keeps its old skin.
- The plan, the message after the cut and the report of "Smooth and repair" say how many places stayed as they were.
- "Moved by up to" now counts what was taken away as well as what was added.
- Splits and models made ready that were saved before are made again without the limit, as they were: the limit is kept with each new step.
- Smoothing a spot by hand has no limit, as there the person marks a bump that should go.
- Known: the search for rough places also takes real folds with large triangles for roughness. They now stay; the search itself is not changed.

## Test results

### 2026-12-27 - Making rough places smooth no longer changes the shape (branch `claude/plan-keeps-shape`)

- New `apps/web/src/split/evenOut.test.ts`, 10 tests: five balls with knobs keep their width to 0.15 mm (without the limit the skin moves by more than 4 mm); plates that are rough by 0.12, 0.25 and 0.5 mm are still made smooth; the distance is measured both ways; the worker keeps the knobs, and a step without the limit still runs without it.
- Private figures, the smoothing step only, 150 mm tall: the largest move was 3.48 mm before; every place that moved more than its limit now stays as it was. At 90 to 110 mm no place on them counts as rough.
- OPEN, not to be merged yet: with main (going over the parts) merged in, 149 of 157 touched tests passed and 8 in `recutSafe.test.ts` failed, some by their time limit. Three were run alone and fail there too; the one of them that was also run on main passes there. After a correction the whole ball is cut again, not only the changed part, and a connector chosen by hand is lost.
- What refuses it: the check of the skin area in `rejoin` (`offMm2`, 5 mm2). The joined body itself is sound: closed, its volume right to 0.0003 mm3, all of the outside there within 0.002 mm (`intact`). Its skin is 9.842 mm2 more than the cuts say, because 9.841 mm2 of the parts lies exactly on the skin of the model but is marked as a face of a cut. It shows now because the ball keeps its own skin and is not smoothed first.
- Planned fix: in that sum (`amount`), a face of a cut that lies on the skin of the model within `edgeMm` and looks the same way counts as skin. The limits stay as they are. Needs a test of its own in `rejoin.test.ts`.

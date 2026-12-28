## Changelog

### 2026-12-27 - Making rough places smooth no longer changes the shape

- Before a plan, after a cut and in "Smooth and repair", rough places are made smooth by laying new skin across them. Nothing limited how far that skin could lie from the old one, so a knob could lose its tip and a fold could be filled in. Now a place may move only as far as goes with its roughness (3.5 times the roughness of the whole place, as its highest points stand out some 3 times as far, and 0.1 mm more, never over 0.6 mm), measured both ways over all of its old and new skin (`packages/mesh/src/evenOut.ts`, `splitterDefaults.even`). The 0.1 and the 0.6 mm are real, printed mm at the size the model has when it is split: they do not grow with the figure. A place that would move further keeps its old skin.
- The plan, the message after the cut and the report of "Smooth and repair" say how many places stayed as they were.
- "Moved by up to" now counts what was taken away as well as what was added.
- Splits and models made ready that were saved before are made again without the limit, as they were: the limit is kept with each new step.
- What is protected by hand stays as it is here too: a rough place beside it is made smooth up to it, within the limit.
- Smoothing a spot by hand has no limit, as there the person marks a bump that should go.
- Known: the search for rough places also takes real folds with large triangles for roughness. They now stay; the search itself is not changed.
- Going over the parts: after a correction, a figure that keeps its own skin was cut again from the start, and a connector chosen by hand was lost. The check before the parts are joined counted 9.8 mm2 of skin too many, as a cut had marked skin of the model as a face of its own. Skin is now counted by where it lies (`rejoin.ts`); the limits are the same.

## Test results

### 2026-12-27 - Making rough places smooth no longer changes the shape (branch `claude/plan-keeps-shape`)

- New `apps/web/src/split/evenOut.test.ts`, 10 tests: five balls with knobs keep their width to 0.15 mm (without the limit the skin moves by more than 4 mm); plates that are rough by 0.12, 0.25 and 0.5 mm are still made smooth; the distance is measured both ways; the worker keeps the knobs, and a step without the limit still runs without it.
- Private figures, the smoothing step only, 150 mm tall: the largest move was 3.48 mm before; every place that moved more than its limit now stays as it was. At 90 to 110 mm no place on them counts as rough.
- `rejoin.test.ts`, 16 tests: 100 mm2 of the outside marked as faces of a cut are counted as skin, which was refused before, and a cap that is there twice is still refused.
- `evenOut.test.ts`: with half of a rough place protected, every protected triangle is still there and the rest is smooth; with all of it protected nothing is changed.
- Three of the private figures at the heights they are printed at: the plans are the same with and without the limit. At 150 mm they differ, as places that were smoothed too far keep their skin.
- A ball that keeps its sharp knobs is cut in a finer way than one that was smoothed first, so the tests that cut it take about five times as long (20 s became 100 s for one of them on a busy computer).

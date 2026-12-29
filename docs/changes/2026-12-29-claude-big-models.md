## Changelog

### 2026-12-29 Large models: the first click on a part answers sooner

- A model of a million triangles was seen after a few seconds and turned smoothly, but the first click with Click a part waited a long time while the model was looked over. That now takes a good deal less, most of all on the largest models.
- Looking for faults after opening is a little quicker as well.
- Nothing else changes: what a click takes, the colors, the names of the parts and the faults found are the same as before.
- For developers: `SmallestCut` pushes the flow by heights on large nets with few ties (the trees of before stay for all others), `evenLabels` works on packed lists, spots on one piece no longer add up that piece again each time, and `crossings` asks its tree for a few neighbouring triangles at once.

## Test results

### 2026-12-29 Large models: the first click on a part answers sooner

- New tests against the plain way: the cut of a sheet of 24,000 places both ways (same places, same cost), crossing pairs of two balls through each other (same pairs, order and depths; also for some triangles only and up to a limit), the order of numbers.
- New measurement in Chrome, only when asked for (`CHARM_BIG=0.3,1,2 npx playwright test big-models.perf` in apps/web): time to seeing, to being free, to the first click, pictures a second, memory. It makes its own figures; `CHARM_BIG_FILES` takes files of the computer.

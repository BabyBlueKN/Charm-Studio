## Changelog

### 2026-12-26 - 3D Splitter - Check parts after Split it for me

A plan that makes new parts now asks the model worker to check them once their pegs are ready. It runs beside whatever is done next: turning the model and choosing parts go on with it, another step makes it wait and start again, and other parts end it quietly. A single line below the parts opens the Print step and shows the marks on request. Findings on the same part are grouped by kind, with catches and overlaps first. Tiny flakes stay in the details and do not add to the short count. Check again stays available. Undo and redo can reuse the last answer for a step while the model is open. A hand cut or opening a stored model does not start a check.

## Test results

### 2026-12-26 - self-check - local verification

The two-piece plan regression first failed with zero calls to checkParts. The new tests cover waiting for pegs, marking only on request, cancellation and late replies, undo and redo, a hand cut, worker failure, reopening, grouping and flake counts.

Typecheck passed. Lint passed with 10 existing warnings outside the change. Vitest passed 119 tests across partsCheck, worker, model, beforePrint, keptResults, ready and twice with at most three workers. After extending the tests and refining history matching, the model and beforePrint files passed all 41 tests and the new keptResults replay test passed separately. The change file check passed.

Six synthetic pairs of 10 mm radius spheres, centres 21 mm apart, using the mesh test sphere helper with 8, 16, 32, 64, 128 and 224 rows. One local Node run before and one after, timing the checkParts generator alone with the standard splitter settings. All returned zero findings. The engine is unchanged. These timings exclude mesh creation, worker messaging, scheduling and drawing. Differences between runs are not evidence of a speedup.

| Total triangles | Before (ms) | After (ms) | Longest step after (ms) |
| ---: | ---: | ---: | ---: |
| 448 | 77 | 69 | 25 |
| 1,920 | 42 | 49 | 14 |
| 7,936 | 48 | 46 | 12 |
| 32,256 | 63 | 57 | 12 |
| 130,048 | 150 | 133 | 26 |
| 399,616 | 430 | 382 | 83 |

Cancellation takes effect in the worker at a yield. A heavy step may delay another worker request. The screen does not wait for the check. No private figures used. The browser test was written for the lead, who ran it (see below). No slicing or print validation.

### Review of the change

The lead read the change. At first any click or turn of the model ended the check for good, and on a real figure it would seldom have finished; now it goes on, or waits and starts again, with a test for both.

### All checks

Typecheck, lint and build passed. 3,884 unit tests and 60 browser tests (parts check, model split, clean split) passed. In the browser the made-up figure was split, the line appeared without locking the screen, and a click opened the findings. The time of the check on a real figure in the browser was not measured. NOT TESTED in print.

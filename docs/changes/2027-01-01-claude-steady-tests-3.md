## Changelog

### Undo stays in Split

If placement finishes while you switch from Edit to Split and you keep the split, Undo takes back the cut and leaves Split selected. Edit keeps the placed shapes.

## Test results

### Split and shared model checks

With the old code, late placement made Undo reopen the model and select Prepare. The new test checks the selected tile, cut, placement and Redo. All 26 tests in three related suites passed. The browser check still needs a run under load.

The old test setup routed Prepare checks to a model worker. A late worker import could replace another window's worker with one that never opened the file. Opening a file in one window just before Edit or during a cut in another reproduced the empty design and the cut that left one part. Both checks passed with separate workers. The tests now close models between cases and check Edit right after reload.

The plan tests use a coarser shape with the same four colored knobs. The suite skips unrelated background suggestions and keeps all 200 sequences of 12 steps. No test limit changed.

All 65 tests passed five times in a row in 402.55, 254.97, 216.88, 263.50 and 256.43 seconds. All 65 passed in reverse in 454.81 seconds. The test names matched in exact reverse order. In the fastest run, the plans took 71 seconds and the 200 sequences took 106 seconds.

Typecheck and lint on the changed files passed. Repository lint found five unused symbols in an unchanged browser test. The lead still needs to repeat the Split Undo browser test under load.

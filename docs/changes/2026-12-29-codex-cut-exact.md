## Changelog

### 2026-12-29 Faster mesh cuts with the same face order

Plane cuts collect loose specks by destination and append them once in original order. Bounds and volumes are reused for unchanged meshes within a cut. Plane cuts and inlays distribute faces to bodies in one pass. Inlays also remap selection bytes directly. Cleanup writes surviving faces into typed arrays and checks input closure only when an output still fails to close. Both worker paths use the shared closure check.

## Test results

### 2026-12-29 Cut operation comparisons

Node 26.15.1 on Windows, one Vitest worker. Set CUT_CPU=1 and run `npx vitest run packages/mesh/test/cutExact.test.ts --maxWorkers=1 --reporter=verbose --silent=false`. Seven comparisons passed in a 5.02 second run. Process CPU milliseconds per call (user plus system), batching short operations to reach at least 62.5 ms of CPU time. Single run, with different call counts and possible warm-up effects. These isolated timings cannot be added to predict a complete cut.

| Operation | Before | After | Calls before / after |
| --- | ---: | ---: | ---: |
| 2 Attach 98 specks to two destinations | 656 | 6.5 | 1 / 12 |
| 3 Extract 100 bodies | 343 | 109 | 1 / 1 |
| 4 Check 98 specks against a large part | 296 | 3.5 | 1 / 18 |
| 5 Check a closed output from a large input | 203 | 0.12 | 1 / 525 |
| 8 Keep 299,700 faces | 140 | 10.5 | 1 / 6 |
| 9 Sort and read volumes of 100 bodies | 125 | 7.8 | 1 / 10 |
| 10 Remap selection | 47 | 2.29 | 2 / 34 |

Synthetic inputs used one 300,000-triangle ring or 100 rings of 3,000 triangles each, plus small boxes where applicable. Reference comparisons cover mesh buffers including signed zero and source IDs, attachment order, proximity decisions, stable volume ties, open and repaired outputs, single-body extraction and empty selections. Self-review only. No browser or full-suite run.

Targeted Vitest with --maxWorkers=1 passed 67 tests across cutExact, cut, inlay, cleanSplit and through (480.56 seconds). After removing an unused timer initializer, the seven cutExact tests passed again. ESLint passed on all four changed source files and cutExact.test.ts.

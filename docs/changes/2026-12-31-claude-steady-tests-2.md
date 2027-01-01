## Changelog

### Steadier cut and worker tests

- Compare the median of three paired thread CPU ratios for the three-color cut. Switch which cut goes first. A single fast baseline used to set the limit for every run.
- Fail or stall the peg preview with two parts. Let the worker build the three new parts. Check that the preview ran.
- Wait for the worker to start before canceling or closing. Cover both a late empty reply and no reply.
- Average thread CPU time over five scans of each cone size. Keep both speed limits.

## Test results

### Timing checks

The same strict 1.25 check runs on measured cuts and must reject a simulated 1.4 ratio. The stall guard stays at four seconds. No app code changed.

All seven cases passed ten times each with other work running. No retries.

| Case | Passed | Evidence |
| --- | --- | --- |
| Three-color cut | 10/10 | Three concurrent groups of 4, 3 and 3 runs. All rejected 1.4. Runs took 125 to 172 seconds. |
| Old preview fails | 10/10 | The two-part call failed. The cut produced three parts and a warning. |
| Old preview stalls | 10/10 | The cut finished with a warning and new joints before the guard fired. |
| Cancel a running worker | 10/10 | The worker started, stopped once and left no new part. |
| Close before an empty reply | 10/10 | The worker started and its late reply left the tool closed. |
| Close without a reply | 10/10 | The worker started and the next shape still worked. |
| Cone scan | 10/10 | Both the absolute time and growth checks passed. |

The five web cases ran together ten times. The full shared-hole file also passed all 11 tests. Lint passed with 25 warnings, none in the edited tests. TypeScript passed for all 2,039 tracked inputs. The workspace typecheck found five errors in one ignored script. Local HTTP connections were blocked, so the two window tests remain unchanged.

### Other timing tests

These are tracked test files. Each name below ends in `.test.ts`. Lines point to checks or shared timer helpers. The list includes simulated delays and polling. It excludes logging alone, sample dates, fake clocks and test runner timeouts.

Speed checks under `packages/mesh/test` include the following.

- `cleanSplit` 302, `enhance` 272, `joinSliders` 183, `lighten` 302, `printability` 213 and 255, `printabilityLoad` 54, 62 and 70.
- `props` 173, `rough` 144, 146 and 184, `seamCheck` 209, `seat` 371, 372 and 547, `softMove` 51, `stand` 140, `textOn` 405, 435 and 436.

Speed checks under `apps/web/src` include `measure/surface` 85, `printers/load` 64, `printing/readList` 60 and `split/planShape` 74.

Waits under `apps/web/src` include the following.

- `ai/redraw` 130, 143, 169-178 and 268, `ai/splitContract` 64 and 71, `generate/server` 36, 324 and 411, `inventory/readPictures` 50, `inventory/windows` 15, 35 and 125, `phone/prepare` 42.
- `pose/undo` 34, 56, 72, 111, 122, 138, 160, 191, 203 and 279, `state/sharedAsk` 16, 46 and 47.
- Under `split`, see `beside` 169, `cutTool` 468, 541 and 544, `dots` 10, `even` 23 and 89 before the fix, `freeButton` 13, `kept` 85, `keptResults` 50, `quick` 107 and `ready` 25.
- Also under `split`, see `recut` 439, `recutSafe` 185 and 298, `repairKept` 30, `shift` 8, `strays` 10, `touchLeave` 10, `twice` 17 and `worker` 105 before the fix.
- Zero-delay callbacks appear in `contours/warm` 18, `printing/checkWorker` 18, `split/byHand` 13, `split/worker.colours` 104 and 106, `state/keptSplits` 16, `state/oneUndo` 12, `state/oneUndoFour` 11, `state/oneUndoMany` 32 and `state/oneUndoWalk` 16.

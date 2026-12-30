## Changelog

### 2026-12-29 Connector choices in plans, Undo and fit tests

- A loose peg on a flat face keeps the gap chosen in the plan. Without an override it follows the global gap.
- Changing the global gap takes one Undo step. Undo restores the previous gap and leaves the preceding connector choice in place.
- Individual fit tests use upright, fully round samples for built-in pins. Loose pegs use the shape of the finished joint for both samples and holes, including saved D and hex shapes. Saved layouts and project formats are unchanged.

## Test results

### 2026-12-29 Connector choice regressions

Before the fixes, the planned 0.30 mm gap was missing after the cut and Undo removed a three-hole choice. The 6 mm pin sample measured 5.10 mm in one direction. The D and hex samples both measured 6 mm where their sections called for 4.50 and 6.93 mm respectively.

Ran each file separately with `npx vitest run <file> --maxWorkers=1`. All 112 tests passed.

- `model.test.ts` passed 45 tests, including the planned gap after cutting.
- `magnetActions.test.ts` passed 13 tests, including Undo and Redo of the gap.
- `joinSliders.test.ts` passed 15 tests, including sample dimensions, hole sections and three closed shells for each test piece.
- `keptResults.test.ts` passed 39 tests, including reopening a saved split and reusing cached geometry.

ESLint passed on the changed TypeScript and TSX files. Self-review only. No full suite, browser tests, slicing or physical fit checks.

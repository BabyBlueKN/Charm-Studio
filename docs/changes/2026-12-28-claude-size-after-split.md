## Changelog

### 2026-12-28 - Another size after a split

Change height, width or depth after splitting, or click a point to set the height up to it. The Splitter replays the cuts and corrections, keeps deleted parts out and carries filament paint onto the new surfaces. Pegs, gaps and room behind seams retain their millimetre settings. Cancel keeps the previous model and its Redo history. Undo restores the previous size in one step. Only the last size is kept for that: a second Undo says so once and goes back through the cuts after it. Two pins set far apart stay within what can be stored, and their joint is named. Protected places are let go, and that is said too.

## Test results

### 2026-12-28 - Split replay at another size

A flat joint on a synthetic tapered cylinder measured 0.20 mm median interior clearance at both 60 and 90 mm height. The rim closed at both sizes. An exploratory irregular mesh had an early interior contact at the larger size. Review that case separately before drawing conclusions about fit on irregular surfaces. No physical print was tested.

- All six resize tests passed in the focused run, including deleted parts on reopen, painted strokes, Cancel during reading and cutting, grouped cuts, Undo and Redo. The focused model, recipe, resize and shared-model run passed 140 of 141 tests.
- The full Splitter and shared-model run started during integration. It passed 712 tests, failed six and skipped three. Four of the six passed on subsequent runs. Two timed out again with unchanged limits, partial plan replay in sharedModel.test.ts (240 s) and the groove fallback in worker.shell.test.ts (60 s).
- ESLint passed on the changed TypeScript files. The repository typecheck reported two errors in a local, untracked mesh test. Checking all 1,386 tracked TypeScript inputs with the same compiler options produced zero diagnostics.
- The sandbox denied localhost connections. Playwright timed out waiting for the server before any browser assertions ran. Independent review and the browser run remain open.
- An independent review found two faults, both fixed with a test each: two pins 70 mm apart became 140 mm at twice the size, which the app stored and could not read again; and after two sizes the second Undo took away a cut without a word. A split that could not be read again is now refused before the old size is let go.
- The first step of the splitter is 248 px high, 163 before: width, depth and "Up to a point" are new there. The size of one part stands in the parts list only.

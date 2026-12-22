## Changelog

### 2026-12-22 Split it for me: eyes and mouth get their tapered back again, and models it split open again (fix)

- "Split it for me" kept its cuts of eyes, mouths and other pieces without a `cleanup`, so they were made as by the first version: no tapered back. They now go through `splitStep` like a split by hand (`planTries`) and carry the cleanup of now.
- The app refused such a model when it was opened again (a cut without a cleanup beside pegs of layout 2, which `recipeProblem` took for a damaged file), so it opened with none of its parts. The kept model itself was not changed. A cut with no cleanup is now accepted and made as it was (cleanup 1). An explicit cleanup of 1 to 3 beside pegs of layout 2 is still refused.
- Both came with the merge of CX-37 into main (PR 177). No new cleanup or peg layout; models already kept keep the shape they were kept with, also without the taper: split them again to get it.

## Test results

### 2026-12-22 · Planned cuts and their cleanup · Windows, Node 26, Chrome

- Before the fix, on main 14d69bf4 with the generated figure (`paintedFigure`, edge 2, `limbs`): Split it for me made 12 parts; after a reload the model opened with 0 parts and the message "The cuts of this model cannot be read, because they do not fit together. Its pegs are laid out in the newer way (layout 2), which comes with cleanup 4, but a part was split off with cleanup 1…".
- `apps/web/src/split/fixtures/planned-no-cleanup.json` is the recipe main kept in that run (a generated figure, no file of the owner).
- `worker.planned.test.ts`: the five pieces of that recipe, cut again, give the volumes they were kept with; cut by a new plan, both eyes and the mouth get a tapered seat and an estimated support of 0.
- `recipe.test.ts`: a missing cleanup beside layout 2 is read and replays as cleanup 1; 1, 2 and 3 are refused; planned steps carry `CLEANUP`.
- `model-split.spec.ts` in Chrome, two new tests: the recipe kept by main opens with all 12 parts, no problem shown, and is kept again with the same cuts and volumes; the eyes of a new plan show "Tapered seat" and the model opens again with the same parts.
- `npx tsc -p tsconfig.json`, `npm run lint` (0 errors, 6 warnings) and `npm run build`: pass.
- `npx vitest run`: 1757 passed, 7 skipped, 3 failed: `cutter.test.ts` and `duolock.test.ts` timed out, and `enhance.test.ts` took 1609 ms for a limit of 1500. Run again alone, the three files pass (51 tests). None of them uses the changed code.
- `model-split.spec.ts` in Chrome on the dev server: 46 passed. On the production build the two new tests pass.
- Not done: nothing sliced or printed; self-review only.

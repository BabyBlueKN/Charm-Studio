## Changelog

### 2026-12-29 - Variable layer height, variable filling and print order in plain sight (#363)

- "How each part prints" has one row for each: "Layer height" (Even or Variable), "Filling" (Even or Variable, then Light, Normal or Strong) and "Print order". The order was a closed line that was missing on many plates. Now it says "lowest first", "your own", or why there is no order; where all parts are printed together, one click on "One after another" changes that.
- "or click a part on the plate" stands beside the choice of the part. "More: a place of your own" is now "Filling between two heights".
- The plates are planned with the height of the last printed layer, as the check of the order counts. Before, a part a little under the height of the rod could be planned onto a plate that the check then refused, so that no file could be saved.
- A printer without a known head room is named in full in the message.
- What a change takes is the difference of the two figures that stand beside it: "Before 25 min, now 50 min" says 25 min more, not 20.
- "No layers here" beside the number of parts is now "Estimates only", with where the exact figures are behind "?".

## Test results

### 2026-12-29 - Plates planned with the last layer (#363)

- `packages/bambu3mf/test/turns.test.ts`: three blocks at 0.12, 0.16, 0.2 and 0.28 mm in four mixes of heights; these failed before the repair and pass now.
- One expectation in `shapeLayers.test.ts` changed with the estimate of train 3, which counts each part's own layers. Two parts printed together, only one of them at the fast end, share no layer, and every layer has a least time to cool: the pair takes longer, not shorter. With the cooling taken out of the estimate for a trial, the old expectation held again.
- Browser: `apps/web/e2e/print-how.spec.ts`. Not sliced again, nothing printed.

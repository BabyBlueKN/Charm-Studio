## Changelog

### Split off: the edge of an object is a smooth line

- The edge of an object that is split off (`cutObject`) no longer follows the triangles of the model like a staircase. The edge is smoothed over the surface at least a few times whenever the object is several triangles across, also when it is small or when a second small patch is chosen with it. Before, such choices kept the edge exactly as the triangles gave it.
- Where the edge is smoothed only these few times, it stays in the triangles that touch the edge as it was chosen. A patch that the smoothing would take away stays as it was chosen. A model of few, large triangles keeps its edge as before.
- Just off the surface the cut now changes evenly across the edge, so the line wavers less between the points of the cut.
- New numbers in `splitterDefaults.outline` (rounds 4, acrossTriangles 4, keepShare 0.5, held 0.05). NOT TESTED in print. `packages/mesh` now depends on `packages/defaults` for them.

## Test results

### 2026-12-21 · Clean edge of a split-off object · Windows, Node 26

- New `packages/mesh/test/objectOutline.test.ts`: a ball of 32 040 triangles (0.7 mm), a cap chosen across the rows of triangles, with a second small patch. Measured on the edge of the cut-off piece against the circle it follows (before is commit 9d12423, same test):
  - Edge as the triangles come: length 107.5 → 100.7 mm (circle 100.5), off the circle 0.109 → 0.044 mm root mean square, 0.32 → 0.12 mm at most.
  - Edge with teeth of one triangle: length 145.9 → 100.9 mm (circle 100.5), off the circle 0.222 → 0.061 mm root mean square, 0.63 → 0.17 mm at most.
  - The gates pass, the area of the cap is within 2 % of what was chosen, the rim of the seat on the rest is the same line. A small round patch of 24 mm² keeps 95 % of its area.
  - The two edge tests fail on 9d12423 and pass now.
- `npx vitest run packages/mesh`: 23 files, 232 tests pass. Typecheck and ESLint on `packages/mesh/src` pass.
- Time: a ball of 178 928 triangles, cut three times each way: 6.4 to 6.8 s after, 6.5 to 7.0 s before. Working out the edge takes 0.32 to 0.44 s after and 0.30 to 0.37 s before.
- Not done: no run on the owner's models, no browser check, no print. Self-review only, not an independent review.

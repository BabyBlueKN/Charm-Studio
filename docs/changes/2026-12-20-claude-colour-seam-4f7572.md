## Changelog

### Splitter: a smooth seam along a painted edge (opt-in, 2026-12-20)

- `cutObject` and `cutColours` (packages/mesh) take a new last argument `smoothSeam`, off by default. With it the seam follows a smooth line through the steps of the chosen triangles, never more than one triangle from the edge that was chosen, instead of the steps themselves. Before, the edge was only smoothed when the smallest thing chosen had about 140 triangles or more.
- How: the choice becomes a number at each point (the share of the way around it that is chosen, by angle), smoothed without shrinking (Taubin, 10 rounds); points with triangles of one side only keep their side; each island gets the area back that was chosen; a point the line passes close by keeps the line, so an edge that was smooth already stays on its triangle edges. Triangles the line crosses are divided for the cutter only.
- Every check of the cut stays. An island whose skin would change sides by more than the checks allow (0.085 of it, against the 0.1 that is checked) keeps its steps; if the smooth cut fails for any reason, the cut is made as before.
- With `smoothSeam`, the skin on each side of the seam shows the colour of the part it is on. Before, a piece of a triangle kept the colour of the triangle it was cut from, so where the smooth line cut a step off, a sliver of the other colour stayed on the part. Now such a piece is shown as the nearest triangle of its own side (`shownAs` in object.ts changes what the piece counts as, its `source`). The saved model, the 3D view, the colours of a filled place and the next colour cut all read that, so they agree. An island that goes to the other side as a whole, such as a speck that stays with the rest, keeps the colour it was painted. Without `smoothSeam` nothing is shown otherwise than before.
- Filling and connecting after a cut (`cleanSplit`) no longer gives up where the seam runs a hair beside a crease, onto the skin of the body. That happened with and without `smoothSeam`, more often with it. Three causes, each left something without thickness, so that a part was not a closed solid and was left as it was cut:
  - The object kept a film of its skin where the rest was made whole up to that skin. It is now cut clear of the rest made whole instead, only when the first way leaves it open, and only if it loses no more than 1 % by that.
  - Along the old seam the rest kept triangles without size, with points on one line or at one place. `stitched` now takes those out (points nearer than 0.0001 mm become one; the triangle across is divided at the point between), only when the part is not closed otherwise and is closed after.
  - Two pieces of the slant around a connector could leave a wall without thickness in the rest. The slant is now made shorter until the rest around the hole stays closed as well, as it already was for the object.
- No check of `cleanSplit` was made weaker; one was added (the rest around a connector's hole). Each of the three is made to apply only where a part would not have been closed, and the tests of `cleanSplit` that were there pass unchanged. That no part that passed before comes out otherwise is not proven beyond those tests.
- Not switched on in the app: `cutColours` keeps `smoothSeam = false`. A saved colour cut has to keep whether it was made with a smooth seam, so that it is made again the same way; that belongs to switching it on.

## Test results

### Smooth seam of a colour cut (2026-12-20, automated, packages/mesh/test/colourSeam.test.ts)

Made-up models only: a ball of radius 20 mm with a round patch painted triangle by triangle.

| Model | Seam | Length (circle) | Furthest from circle | RMS from circle | Skin of the other colour | Skin not in the colour of the circle |
|---|---|---|---|---|---|---|
| 2,208 triangles, patch of 137 | steps (as without `smoothSeam`) | 90.50 mm (70.96) | 1.39 mm | 0.53 mm | 2.80 mm2 | 9.62 mm2 |
| | smooth, first version | 71.52 mm | 0.43 mm | 0.21 mm | 24.39 mm2 (5.6 % of the patch) | not measured |
| | smooth, now | 71.52 mm | 0.43 mm | 0.21 mm | 0 | 3.94 mm2 |
| 5,040 triangles, patch of 53 | steps (as without `smoothSeam`) | 42.33 mm (31.09) | 1.01 mm | 0.38 mm | 0.53 mm2 | 3.67 mm2 |
| | smooth, first version | 31.70 mm | 0.55 mm | 0.21 mm | 8.91 mm2 (11.3 % of the patch) | not measured |
| | smooth, now | 31.70 mm | 0.55 mm | 0.21 mm | 0 | 1.44 mm2 |

- "Skin of the other colour": skin on a part that is shown as a triangle of the other side. It is 0 by how it is made, and the test asks for exactly 0. "Skin not in the colour of the circle" does not depend on that: skin whose colour is not the one the circle that was meant gives it, by where the middle of each piece lies. PASS.
- Each piece of skin is shown as the triangle it lies on or one no further than two triangles away; each colour keeps its painted area within 2 % of the patch; in three colours every part shows only its own colour; a second run gives the same colours. PASS.
- The same tests with the change taken out (object.ts as it was): 24.39 and 8.91 mm2 instead of 0, and "part 0 shows triangle 18688 in the colour of part 2". FAIL, as they should.

- Parts closed (`checkMesh` ready), volumes add up to the model within 0.1 %, parts share less than 0.05 mm3; the same parts on a second run; cut at the first try.
- Patches of 10 and 17 triangles, and a strip one triangle wide, keep their steps: the parts are the same as without `smoothSeam`.
- 398,160 triangles in three colours (two round patches): 9.1 and 10.1 s without, 8.4 and 9.8 s with a smooth seam and the colours set right, two runs each on the development machine (first version: 10.9 to 12.3 s against 11.2 to 11.8 s). The test asks for no more than 1.25 times. PASS.

### Filling and connecting beside a seam (2026-12-20, automated, packages/mesh/test/colourSeam.test.ts)

Made-up models only: a long round body with a raised strip on its belly, cut off along its foot, then `cleanSplit` with the sizes of cleanSplit.test.ts.

| 16 strips (3.5 to 9 mm wide, 20 to 36 long, 0.8 to 1.5 high, triangles of 1.0 to 2.0 mm) | Not filled and no connector, without `smoothSeam` | With `smoothSeam` |
|---|---|---|
| Before | 3 | 5 |
| Now | 0 | 0 |

- Why it failed, found by looking at the place where a part was not closed: the three causes in the changelog. The first was behind all 8 (with it alone put right, 6 passed); behind it the second showed on 2 and the third on 1.
- 2 of the 16 strips get their connector but are not filled, the same with and without `smoothSeam`, before and now.
- Four of them are tests now (three with a smooth seam, one without): filled, bars as connector, parts closed (`checkMesh` ready), together the model again within 1 %, sharing less than 0.5 mm3. PASS. With cleanSplit.ts as it was, all four: FAIL ("expected [false, false] to deeply equal [true, true]"), as they should.
- The sweep itself is not kept as a test (about 3 minutes).
- `npx tsc -p tsconfig.json --noEmit`: PASS. `npx eslint --max-warnings 0` on the three changed files: PASS. `npx vitest run packages/mesh apps/web/src/split`: 24 files, 251 tests, PASS (123 s).
- How much longer `cleanSplit` takes on a large model with many objects (each object is now read once more, and the rest around each connector twice): NOT RUN. On the strips of 20,000 triangles the extra check of the rest took 0.15 to 0.3 s per connector.
- Outstanding: only strips were swept. Painted round patches and domes, where the first version made no difference, were not swept again. Whether saved colour cuts change when replayed: not with `smoothSeam` off (nothing is shown or cut otherwise); with it on there are no saved cuts yet.

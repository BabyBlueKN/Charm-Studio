## Changelog

### Splitter: a smooth seam along a painted edge (opt-in, 2026-12-20)

- `cutObject` and `cutColours` (packages/mesh) take a new last argument `smoothSeam`, off by default. With it the seam follows a smooth line through the steps of the chosen triangles, never more than one triangle from the edge that was chosen, instead of the steps themselves. Before, the edge was only smoothed when the smallest thing chosen had about 140 triangles or more.
- How: the choice becomes a number at each point (the share of the way around it that is chosen, by angle), smoothed without shrinking (Taubin, 10 rounds); points with triangles of one side only keep their side; each island gets the area back that was chosen; a point the line passes close by keeps the line, so an edge that was smooth already stays on its triangle edges. Triangles the line crosses are divided for the cutter only.
- Every check of the cut stays. An island whose skin would change sides by more than the checks allow (0.085 of it, against the 0.1 that is checked) keeps its steps; if the smooth cut fails for any reason, the cut is made as before.
- Triangles keep the colour of the triangle they came from. Where the smooth line cuts a step off, a sliver of the other colour stays on the part.
- Not switched on in the app: `cutColours` keeps `smoothSeam = false`. See the test results for why.

## Test results

### Smooth seam of a colour cut (2026-12-20, automated, packages/mesh/test/colourSeam.test.ts)

Made-up models only: a ball of radius 20 mm with a round patch painted triangle by triangle.

| Model | Seam | Length (circle) | Furthest from circle | RMS from circle | Skin of the other colour |
|---|---|---|---|---|---|
| 2,208 triangles, patch of 137 | steps (before) | 90.50 mm (70.96) | 1.39 mm | 0.53 mm | 2.8 mm2 |
| | smooth | 71.52 mm | 0.43 mm | 0.21 mm | 24.4 mm2 (5.6 % of the patch) |
| 5,040 triangles, patch of 53 | steps (before) | 42.33 mm (31.09) | 1.01 mm | 0.38 mm | 0.5 mm2 |
| | smooth | 31.70 mm | 0.55 mm | 0.21 mm | 8.9 mm2 (11.3 % of the patch) |

- Parts closed (`checkMesh` ready), volumes add up to the model within 0.1 %, parts share less than 0.05 mm3; the same parts on a second run; cut at the first try.
- Patches of 10 and 17 triangles, and a strip one triangle wide, keep their steps: the parts are the same as without `smoothSeam`.
- 398,160 triangles in three colours (two round patches): 10.9 to 12.3 s before, 11.2 to 11.8 s with a smooth seam, three runs each on the development machine. The test asks for no more than 1.25 times.
- With `smoothSeam` forced on for every `cutObject`, all of object.test.ts passed, and 3 of the tests in cleanSplit.test.ts failed (filling and connecting after the cut did not pass its checks on the raised strip, and one skin measure of 0.99900 against 0.999). In a sweep of 5 raised strips the clean split failed on 1 before and on 2 with a smooth seam; on 3 painted round patches the result was the same, and on 5 domes it did not fail either way (one dome was filled only with the smooth seam). So it is not switched on for `cutColours` yet. Outstanding: why the clean split is this sensitive to where the seam lies; whether saved colour cuts may change when replayed.

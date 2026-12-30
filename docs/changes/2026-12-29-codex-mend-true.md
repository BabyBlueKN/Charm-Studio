## Changelog

### 2026-12-29 - Repair and Simplify keep two walls apart, leave no splinters and keep low ridges

- **Two open surfaces that nearly touch are no longer joined without a word.** Open edges within 0.02 mm of each other became one, also where they were of two surfaces that are not connected: two open boxes 0.015 mm apart came out as one closed body, reported as ready. Whether that is one surface with a crack or two walls cannot be told from the triangles. Repair now leaves such a model as it is and says so (`MendFinding`), Prepare shows where in red and asks: "Join them" or "Keep them apart". The choice is kept with the step. Cracks within one surface are closed by themselves, as before. Edges are compared along their length, so it is also seen where the points of the two are not across from each other, and an island in a ragged hole that only touches the rim with its corners is no such case.
- **No splinters where a hole was filled** (`packages/mesh/src/thinPatch.ts`). An opening 10 mm long and 0.001 mm high was covered with a triangle 10,000 times as long as it is high. Now the triangle beside a slit is divided at the points across from it, and the slit is gone: no point moves, and each piece keeps its colour. Splinters left in the filling of a wider hole go into the triangle beside them in the same way. Where one lower than 0.002 mm has to stay, the hole is filled as before and the line in Prepare says how many.
- **Holes that touch each other in a point are filled each by itself**, two or many at one point, and one that touches itself with its own rim. They went round as one hole before, with triangles without height between the copies of the point.
- **A hole of two triangles follows the surface.** Its four corners can be divided in two ways that look alike when seen flat, and about one in three on a ring came out as a dent. The way that bends less against what is beside it is taken.
- **What could be repaired before still can be.** Where the new way gives no sound model, or one that goes through itself, the old way is tried as well, and the one that goes through itself less is taken.
- The cause of most of the tangled skin at such slits: points of the two edges that were joined got a copy each when the surfaces were turned alike, so the crack stayed open by numbers and was filled with triangles without height. They are one point again now.
- **Low ridges and grooves keep their height when a model is simplified.** Simplify may move the surface by 0.02 mm, so a crisp ridge lower than that could go. Edges that turn by more than 30°, stand out or go in by less than 0.02 mm and go on in a line of 1 mm or more now stay in their place, with what is around them. Shorter ones are the roughness of the skin and may go; so may a single low point.
- **The volume told after Simplify is that of the simplified model**, not the one from before, as are the other results of its check.
- Limits: `splitterDefaults.ready.mend.thin` (`underMm` 0.01, `times` 20, `leastMm` 0.002), `ready.mend.shells` 'ask', `lighten.crests` (`deg` 30, `longMm` 1). Steps kept before lack them, are read as they are and are made again as they were.

## Test results

### 2026-12-29 - Repair and Simplify against what they did before

Models made from triangles in the tests (`packages/mesh/test/mendTrue.test.ts`, 27 tests; `mend` and `lighten` without the new sizes are what they were before).

| Case | Before | Now |
|---|---|---|
| Two open boxes 0.015 mm apart | 1 closed body, ready, nothing said | unchanged, not ready, `near-shells` with 8 places; joined or kept apart (2 bodies, 1000.00 mm³) when chosen |
| Opening 10 mm long, 0.001 mm high | triangle 10,000 times as long as high | no such triangle, no new point, 2 pieces in the colour of the triangle beside it |
| Two missing triangles with one corner in common, 60 places on a ball, a ring and a box | filled as 1 hole, triangles without height left | 2 holes, the volume of the whole model, no splinter |
| Hole of two triangles in a ring, 69 places | 23 with a dent | 0 |
| Ridge 0.015 mm high, 0.01 mm half as wide | 0.0058 mm high (1 piece), 0.0000 (20 pieces) | 0.0150 mm all along |
| Groove 0.015 mm deep, the same width | 0.0058 mm, 0.0000 | 0.0150 mm |
| Volume told for that ridge | 1000.0015 mm³, the triangles held 1000.1894 | the same number as `checkMesh` of the new triangles |

- 475 random models from balls, boxes, a slab and a ring, the repair of main and this one on the very same triangles (a script, not a test that stays; a smaller one of ragged holes is in the tests):

| | Main | Now |
|---|---|---|
| Round, long, ragged and scattered holes (319): repaired | 248 | 302, all of the 248 among them |
| The same: places where the surface goes through itself | 9 | 0 |
| The same: triangles lower than 0.002 mm | 2,340 | 147, all of them told |
| Slits with other points on each side, up to 0.035 mm off (156): repaired | 156 | 156 |
| The same: places where the surface goes through itself | 3,990 | 666, all with points further off than a crack may be wide |
| The same: triangles lower than 0.002 mm | 1,036 | 22, all told |

  No model goes through itself more often than with main. Against the whole model, before the triangles were taken out, the filling lies further off by more than 0.01 mm in 1 case and nearer in 41.
- `ready.test.ts`: the way through the tube in one test lay in its corner, with two walls in the same place; it now lies in the middle, as the test says.
- Where the old way has to be tried as well, the repair takes up to about twice as long.
- Time of the processor on a two-coloured ring of 600,000 triangles, old and new in turn, Node 26.15.1, on a computer with other work: repair of a model with 3 holes 14.0 and 15.4 s before, 15.6, 15.7 and 16.0 s now (about 7 % more; once more with the last changes: 18.6 s and 19.9 s, on a busier computer); simplifying 13.2, 13.3, 13.9 and 14.0 s before, 13.9 s now, with the same triangles.
- Six real figures 100 mm high, 526,000 to 1,109,000 triangles: without the least length of a line, 36 to 52 % of their triangles would have counted as beside a ridge and stayed. With 1 mm it is 0.00 to 0.17 %. Only the search was run on them, not all of Simplify. None of the six has an open edge, so they do not show how holes are repaired.
- The short run of the pull request on GitHub: typecheck, lint, build and the tests this change can reach passed for its first commit, with `ready.spec.ts` in the browser (18 of 18 there, the question about two surfaces among them). The full run was not made yet.

## Changelog

### 2026-12-29 - Repair and Simplify keep two walls apart, leave no splinters and keep low ridges

- **Two open surfaces that nearly touch are no longer joined without a word.** Open edges within 0.02 mm of each other became one, also where they were of two surfaces that are not connected: two open boxes 0.015 mm apart came out as one closed body, reported as ready. Whether that is one surface with a crack or two walls cannot be told from the triangles. Repair now leaves such a model as it is and says so (`MendFinding`), Prepare shows where in red and asks: "Join them" or "Keep them apart". The choice is kept with the step. Cracks within one surface are closed by themselves, as before. Edges are compared along their length, so it is also seen where the points of the two are not across from each other.
- **No splinters where a hole was filled** (`packages/mesh/src/thinPatch.ts`). An opening 10 mm long and 0.001 mm high was covered with a triangle 10,000 times as long as it is high. Now the triangle beside a slit is divided at the points across from it, and the slit is gone: no point moves, and each piece keeps its colour. Splinters left in the filling of a wider hole go into the triangle beside them in the same way. Where one lower than 0.002 mm has to stay, the model is left as it is and Prepare says that the hole is too thin to be filled cleanly.
- The cause of most of the tangled skin at such slits: points of the two edges that were joined got a copy each when the surfaces were turned alike, so the crack stayed open by numbers and was filled with triangles without height. They are one point again now.
- **Low ridges and grooves keep their height when a model is simplified.** Simplify may move the surface by 0.02 mm, so a crisp ridge lower than that could go. Edges that turn by more than 30°, stand out or go in by less than 0.02 mm and go on in a line of 1 mm or more now stay in their place, with what is around them. Shorter ones are the roughness of the skin and may go; so may a single low point.
- **The volume told after Simplify is that of the simplified model**, not the one from before, as are the other results of its check.
- Limits: `splitterDefaults.ready.mend.thin` (`underMm` 0.01, `times` 20, `leastMm` 0.002), `ready.mend.shells` 'ask', `lighten.crests` (`deg` 30, `longMm` 1). Steps kept before lack them, are read as they are and are made again as they were.

## Test results

### 2026-12-29 - Repair and Simplify against what they did before

Models made from triangles in the tests (`packages/mesh/test/mendTrue.test.ts`, 19 tests; `mend` and `lighten` without the new sizes are what they were before).

| Case | Before | Now |
|---|---|---|
| Two open boxes 0.015 mm apart | 1 closed body, ready, nothing said | unchanged, not ready, `near-shells` with 8 places; joined or kept apart (2 bodies, 1000.00 mm³) when chosen |
| Opening 10 mm long, 0.001 mm high | triangle 10,000 times as long as high | no such triangle, no new point, 2 pieces in the colour of the triangle beside it |
| Ridge 0.015 mm high, 0.01 mm half as wide | 0.0058 mm high (1 piece), 0.0000 (20 pieces) | 0.0150 mm all along |
| Groove 0.015 mm deep, the same width | 0.0058 mm, 0.0000 | 0.0150 mm |
| Volume told for that ridge | 1000.0015 mm³, the triangles held 1000.1894 | the same number as `checkMesh` of the new triangles |

- 60 models (balls, boxes, rings) with up to 25 slits each, the two edges with other points. 40 with points up to 0.01 mm off the line: all came out ready, with 3 crossings of the surface with itself (before: 776) and 1 splinter under 0.002 mm (before: 941). 20 with points up to 0.02 mm off to each side, so wider in places than what counts as a crack: 14 were repaired and 6 left as they were with `thin-patch`; before, all 20 were called ready, with 503 crossings. This was measured with a script, not a test that stays.
- `ready.test.ts`: the way through the tube in one test lay in its corner, with two walls in the same place; it now lies in the middle, as the test says.
- Time of the processor on a two-coloured ring of 600,000 triangles, old and new in turn, Node 26.15.1, on a computer with other work: repair of a model with 3 holes 14.0 and 15.4 s before, 15.6, 15.7 and 16.0 s now (about 7 % more, without the first look at the model, which is the same); simplifying 13.2, 13.3, 13.9 and 14.0 s before, 13.9 s now, with the same triangles.
- Six real figures 100 mm high, 526,000 to 1,109,000 triangles: without the least length of a line, 36 to 52 % of their triangles would have counted as beside a ridge and stayed. With 1 mm it is 0.08 % and 0.00 % on the two that were measured again. Only the search was run on them, not all of Simplify. None of the six has an open edge, so they do not show how holes are repaired.
- The short run of the pull request on GitHub: typecheck, lint, build and the tests this change can reach passed for its first commit, with `ready.spec.ts` in the browser (18 of 18 there, the question about two surfaces among them). The full run was not made yet.

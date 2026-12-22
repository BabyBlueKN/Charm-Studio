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
- No check of `cleanSplit` was made weaker; one was added (the rest around a connector's hole). Each of the three is made to apply only where a part would not have been closed, and the tests of `cleanSplit` that were there pass unchanged. A split that was left as cut before can come out filled and connected now: see "Review 1 fixes" for how a split that was kept before is made again as it was.
- Not switched on in the app at first; see "Review 1 fixes" for the tick box and what a split keeps.

### Review 1 fixes (CX-35e, Codex review of 539fcfa, 2026-12-21)

- Merged `claude/splitter-enhance-4f7572` (CX-36). It holds the fix for finding 1 (also on the branch before this one): a connector that stands apart from a thin part and is larger than it was kept in place of the part. `cleanSplit` now leaves the connector out when more than a little of the part would be left behind. The reviewer's case, three bands of a 1.65 mm square rod, is a test here as well.
- Finding 2: taking out triangles without size (`uncapped`) made points nearer than 0.0001 mm one over the whole part, so a hollow thinner than that lost its two sides and went, though a hollow with more than 0.001 mm3 of space is meant to stay. Now only shells that are not closed are worked on; a shell closed by itself stays triangle for triangle. And after any such repair every hollow that is meant to stay has to be there, with its space (within 1 %): if not, the repair is not made, and the part is judged as it was.
- Finding 3: `shownAs` measured from a piece of skin to the wrong points of the model (the number of a point where its place in the list of coordinates was meant), so a piece could be shown as a triangle 2.6 mm away while one of its own side lay 0.01 mm away. It now measures to the three corners of each triangle.
- Finding 4: a face made by an earlier cut has no colour (`source` -1). Where a later smooth seam left a piece of such a face on the other side, the piece was shown as a painted triangle, so what comes after (choosing, finding cut faces, the next colour cut) took it for skin. Such a face is now never shown as anything else, and counts for neither side when an island is judged.
- Finding 5: the three changes to `cleanSplit` above apply with and without `smoothSeam`, so a split kept before them could come out otherwise when made again (the reviewer's strip: left as cut before, filled with bars now), and steps after it would land on other triangles. The cleanup now has a number (`CLEANUP` in packages/mesh, 2 for now; `CleanSizes.cleanup`). A split that is filled or connected keeps it in its step (`cleanup: 2`); a step without it is from before and is made again with cleanup 1, which does none of the three. A step with a cleanup this version does not know is refused as a newer recipe is. Dividing a part along a line (CX-36) stays on cleanup 1, the one it was made and reviewed with.
- Finding 6: an object cut clear of the rest made whole (the first of the three changes) only had to keep 99 % of what the usual way kept, which itself only had to be half of the object: so it could keep less than half. It now has to keep half of the object itself, and no more may break off it to stay with the rest than the usual way leaves, but for rounding (`clearKeeps`).
- Finding 7: what a piece of skin is shown as is now kept apart from where it lies. A part handed back by `cutObject` or `cutColours` keeps in `source` the triangle each piece was cut from, as the checks of a cut read it (`checkCut` passes again on the parts handed back), and has `shown` beside it where a smooth seam shows a piece as another triangle (`TriMesh.shown`; only then). Colours and what is chosen next go by `painted(mesh)`, which gives the part as it is shown. A split by colour carries both from one colour to the next; `cleanSplit` and the app take the parts as painted, so everything kept and shown in the app goes by `source` as before.
- Finding 8: where the seam keeps its steps (something too small for a smooth line, or no edge to smooth), the cut is the one without `smoothSeam` and now so is what is shown: the triangles around which the steps stay are handed from the cutter to `shownAs`, and a piece of one of them is shown as the triangle it was cut from. A choice with a large patch and a small one gets a smooth seam around the large and, around the small, the same triangles shown the same as without `smoothSeam`.
- Switched on in the app: "Smooth seams between colours", a tick box in the list of a split by colour, on for a new split (`splitterDefaults.clean.smoothSeam`). The step keeps `smoothSeam` (yes or no) and is made again with it; a kept split by colour without it is made again as before, without. Splitting off a chosen object is unchanged. NOT TESTED in print.
- The claim that was here, that saved colour cuts do not change with `smoothSeam` off, was wrong for splits that are filled or connected. Corrected below.

### Review 2 fixes (CX-35e, Codex review of 64002ff, 2026-12-21)

- High, the assistant could keep a split by colour that cannot be read back: with a list of colours on the screen, `split_off` through MCP kept the colours with a depth (`deeper`), which `readRecipe` refuses, so the model opened again without its cuts; without a depth it named the rest. Now `split_off` is refused while a split by colour is being looked at ("It has to be made or cancelled in the app first"), and the step of a split is built in one place (`splitStep` in recipe.ts) that never gives a split by colour a depth.
- Medium, the nearest triangle (finding 3 of review 1) was still looked for from one triangle to the next, and only one ring past the first found: beside the pole of a ball, where many thin triangles meet, a piece was shown as a triangle 10.1 mm away with one 0.1 mm away. `shownAs` now looks by place through all the skin of the right side on the same body of the model (a tree of triangles per side and body, made only where a piece needs it).
- Medium, filling brought the other colour back along a smooth seam: what the rest gains under an object reaches the skin of the model along the seam and came with the skin as the model had it there, that of the object (raised strip 5 x 30 x 1.2: 118 triangles, 0.118 mm2). With cleanup 2 the rest now shows no skin of an object that it did not show as it was cut: such a triangle is shown as the nearest skin of the rest as cut (`ownSkin` in cleanSplit.ts). Cleanup 1 is unchanged.
- Medium, a split kept before the checks of CX-36 can come out otherwise even with cleanup 1 (the rod of review 1: its top band was kept as its connector, 1.94 mm3; it is the band now, 0.68 mm3), and the steps after it would then be made on other parts. The checks stay. Two things find it:
  - Every step is now kept with the volumes of the parts it made (`made`, mm3). Made again, a step that gives another number of parts or other volumes (beyond 0.001 mm3 + 0.01 %) came out otherwise.
  - A step from before has no volumes kept. For it `cleanSplit` says when one of the newer checks held something back (`CleanSplit.safer`: a connector that would have stood in for its part, or cut a part into more pieces), which it did not then.
  - Either way the step is made as it comes out now, the steps after it are not made, and the model says so (the words were changed in review 3, below). When it is the last step, it is kept as it is now and a message says so once.
  - A step from before whose result changed for another reason than those two checks is not found. OUTSTANDING.
- Low, `readRecipe` took `smoothSeam` and `cleanup` on steps that are no split off (a straight cut with `smoothSeam: 1, cleanup: 300`). Refused now on every other kind of step.
- Review 2's note on finding 2 of review 1 stands: `uncapped` checks the number of hollows and their space together, not each hollow by itself. OUTSTANDING.

### Review 3 fixes (CX-35e, review of 2608180, 2026-12-21)

- High, a cut that was held back stayed held back for good: the step that came out differently kept the volumes it was kept with (or none), also after the steps that waited behind it were gone, by a new cut or by undo. So the next time the model was opened it was judged changed again, and the new cut after it, made on the parts of now, was held back, and lost with the cut after that. Now the step in the model always has what it made now. What is stored has it as it was kept only while steps wait behind it (`held` and `recipeNow` in model.ts); once they are gone, by a new cut, undo or another size, it is stored as it is now, a step from before included.
- Medium, a step from before was judged by `CleanSplit.safer` alone, which takes the checks of CX-36 to be newer than the recipe. If CX-36 (PR #182) is merged before this change, recipes kept in between have those checks and no volumes, and would be held back for nothing. A recipe now says that it was kept with what its steps made (`checked: 1`, written with every recipe from now on, but not while steps of a recipe from before wait), and `safer` only counts in a recipe without that and for a step without volumes. On the order of merging: a recipe kept by a version with CX-36 and without this change, in which one of those checks held something back when it was first made, is still held back once on the first opening after this change, since nothing in it tells it from an older one; after a new cut or undo it is kept as it is. Merging this change together with or before PR #182 leaves no such recipes.
- A recipe from before that is made again in full is now kept right away with what each step made and with `checked`, so that it is judged by volumes from then on. The same when the last step came out differently: it is kept as it is now, which was only said before and not stored.
- Volumes of a step that cannot be read (`made` damaged) are left out, as if the step had none. Before, the whole recipe was refused and the cuts lost.
- The words when cuts are held back: "Cut 1 of 2 came out differently in this version. The 1 cut after it is kept for now; making a new cut or undoing removes it." ("The 2 cuts after it are kept for now; … removes them.")
- The assistant is told what to do when a split by colour is looked at: "Ask the user to press “Make parts” or “Cancel” in the app; after that an object can be chosen."
- `cleanSplit`: what a newer check holds back in one try counts also when that try does not pass in the end and another is made (`safer` was lost then).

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
- Outstanding: only strips were swept. Painted round patches and domes, where the first version made no difference, were not swept again. Whether saved colour cuts change when replayed: the cut itself not with `smoothSeam` off (nothing is shown or cut otherwise). Filling and connecting after it did change with `smoothSeam` off (review 1, finding 5: corrected 2026-12-21, see below). With `smoothSeam` on there are no saved cuts yet.

### Review 1 fixes (2026-12-21, automated, on the merge with CX-36)

Made-up models only. Each new test was run with its fix taken out again and failed, as it should.

| Finding | Test (packages/mesh/test/colourSeam.test.ts unless named) | With the fix | With the fix taken out |
|---|---|---|---|
| 1 connector in place of a part | three bands of a 1.65 mm square rod, filled and not: each part still lies in itself as cut | PASS | FAIL (a part keeps 23.55 mm3 of itself where 24.50 is asked) |
| 2 hollow lost | strip 8 x 36 x 1.5 mm with a hollow of 10 x 10 x 0.00006 mm in the body, smooth seam: the rest keeps its 12 triangles and 0.006 mm3 | PASS | FAIL (0 triangles) |
| 3 wrong points | every piece of skin the seam moved is shown as the nearest triangle of its side of all of the model, worked out apart, within 0.01 mm; two balls | PASS | FAIL (2.61 mm further than the nearest) |
| 4 earlier cut face painted | lower half of a ball first, then a round patch down to that face, smooth: painted skin on the flat face | 0 mm2, 0 triangles: PASS | 40.60 mm2, 199 triangles: FAIL |
| 5 kept splits made again | strip 5 x 30 x 0.8 mm, triangles of 1.2 mm, `cleanup: 1`: left as cut, 232.547 mm3, 7,430 triangles, the very same points (the reviewer's numbers for the code of before); `cleanup: 2` and none given: filled, bars | PASS | FAIL (filled where it was not) |
| 5 in the app | apps/web/src/split/recipe.test.ts: a step keeps `cleanup`, one without is made again with 1, the number is the one of the geometry, an unknown one is refused | PASS | not run this way (the function is new) |
| 6 less than half kept | `clearKeeps` on both sides of the half and of the 1 % | PASS | FAIL |

- Finding 4 measures another patch than the reviewer's (who found 50.90 mm2 and 246 triangles); the reviewer's own masks were not at hand.
- Measured again, after the fixes: skin of the other colour 2.80 → 0 mm2 (137 triangles; first version 24.39) and 0.53 → 0 mm2 (53 triangles; first version 8.91); skin not in the colour of the circle 9.62 → 3.94 and 3.67 → 1.44 mm2. The same as before the fixes.
- 16 strips swept again (widths 3.5, 5, 8, 9 mm, each 20 x 0.8 with triangles of 1.0, 30 x 1.2 with 1.5, 36 x 1.5 with 2.0 and 30 x 0.8 with 1.2: the same ranges as before, not known to be the same 16). Not filled and no connector, cleanup 2: 0 of 16 without and 0 of 16 with `smoothSeam`. Cleanup 1 (as before): 3 and 1. With a connector but not filled: 5 of 16 each way, with either cleanup.
- `npx tsc -p tsconfig.json --noEmit`: PASS. `npx eslint --max-warnings 0` on the nine changed files: PASS. `node tools/fold-changes.mjs --check`: PASS (128 files).
- `npx vitest run packages/mesh apps/web/src/split packages/render`: 33 files, 315 tests, PASS (192 s, while other agents ran tests on the same machine).
- `npx playwright test --project=chrome model-split clean-split` (port 5182): 37 passed (9.6 min), among them a filled and connected split made again from what was kept.
- NOT TESTED: a real recipe kept by the app before 2026-12-20 opened again (only made-up steps and the strip above); the owner's models; whether cleanup 1 gives the very same triangles as the code of before on every model (one strip compared by volume, triangle count and outcome, 16 by outcome); how much longer `cleanSplit` takes on a large model with many objects; the hollow check on a part with many hollows (it reads the shells of the part once more per repair).

### Review 1, findings 7 and 8, and smooth seams in the app (2026-12-21, automated)

Made-up models only. Each new test of the geometry was run with its fix taken out again and failed, as it should.

| What | Test | With the fix | With the fix taken out |
|---|---|---|---|
| 7 where a piece lies and what it is shown as | colourSeam.test.ts: the parts of the patch of 137 triangles pass `checkCut` again; the middle of every piece lies on its `source`; more than 50 pieces are shown as another triangle; skin of the other colour by `painted` is 0; without `smoothSeam` no part has `shown` | PASS | FAIL (`skin` fails) |
| 8 steps kept | a strip one triangle wide and a patch of 10: positions, triangles, `source` and what is shown are those of the cut without `smoothSeam`, number for number | PASS | FAIL |
| 8 large and small together | ball of 5,040 triangles, a patch of 0.5 rad and one of under 20 triangles in one choice: within 4 mm of the small one every part has the same number of triangles for each (part, `source`, shown) and the same area within 0.002 mm2, points within 0.001 mm of the plain cut (the cutter is worked out for the whole choice at once, so numbers differ in the last decimals); the large patch's seam is as long as its circle and shows 0 skin of the other colour | PASS | FAIL (80 kinds of triangle against 94) |
| kept with the split | apps/web/src/split/recipe.test.ts: `smoothSeam` yes and no are read back, a step without it stays without, anything else or on a split that is not by colour is refused | PASS | not run this way |
| in Chrome | e2e/model-split.spec.ts "review joints and colours…": the box is there and ticked, three parts closed as saved, the kept step says `smoothSeam: true`; unticked, two parts and `false` | PASS | |

- The earlier tests of colours now read them through `painted`: skin of the other colour 0 mm2 on both balls, three colours each on their own part, earlier cut faces unpainted, nearest triangle of its own side. PASS, same numbers as before.
- `npx tsc -p tsconfig.json --noEmit`: PASS. `npx eslint --max-warnings 0` on the changed files: PASS. `node tools/fold-changes.mjs --check`: PASS.
- `npx vitest run packages/mesh apps/web/src/split packages/render`: 33 files, 318 tests: 316 passed, 2 failed on time only while other agents ran tests on the same machine (enhance.test.ts "a ball of 90 000 triangles in under a second and a half", rough.test.ts "400 000 triangles in a few seconds"; neither is touched by this change). Those two files alone right after: 26 of 26 PASS (4.6 s).
- `npx playwright test --project=chrome model-split clean-split` (port 5182): 36 of 37 passed (7.8 min); the one that failed was the step added here to clean-split.spec.ts, which named a kept model by a test id that two models had. With the model named, `clean-split` again: 2 of 2 PASS (53 s), among them a patch split by colour with smooth seams, filled and connected, made again after a reload with the same connector and the same volumes.
- NOT TESTED: a smooth seam on the owner's models or any real painted model in the app (the browser test uses three painted balls); how the seams print; a split by colour with a smooth seam made again after closing and opening the model, other than the one patch in clean-split.spec.ts; time of a split by colour in the app with smooth seams on a large model (the geometry test on 398,160 triangles asks for no more than 1.25 times and passes).

### Review 2 fixes (2026-12-21, automated)

Made-up models only. Each new test of the geometry was run with its fix taken out again and failed, as it should.

| Finding | Test | With the fix | With the fix taken out |
|---|---|---|---|
| High, colours kept with a depth | recipe.test.ts: `splitStep` gives a split by colour no depth, and what it gives is read back after being written as text; e2e/model-split.spec.ts (assistant): with the list of colours open `split_off` is refused with and without a depth, nothing is cut, no step is kept | PASS | not run this way (`splitStep` and the refusal are new) |
| Medium, nearest triangle at the pole | colourSeam.test.ts: ball of 5,040 triangles, patch of 0.3 rad around [0.3, 0.1, 1], added to the test that works the nearest out apart | PASS (within 0.01 mm) | FAIL (10.14 mm further than the nearest) |
| Medium, other colour after filling | colourSeam.test.ts: strip 5 x 30 x 1.2, smooth seam, filled and connected: skin of the other colour on each part; made again: the same points and the same colours | 0 triangles, 0 mm2: PASS | 118 triangles, 0.1176 mm2 on the rest: FAIL |
| Medium, a kept step that comes out otherwise | colourSeam.test.ts: the rod with the review's masks (`AgIQCA==`, `DAg=`), cleanup 1: `safer` is true, the top band has 0.68 mm3, and the straight cut 9 mm up of the review's second step does not pass through it; the strip of review 1: `safer` false. recipe.test.ts: `madeOtherwise` by kept volumes and, without them, by `safer`; `made` is read back and refused when damaged | PASS | not run this way (new) |
| the same, in Chrome | e2e/model-split.spec.ts: a box cut twice keeps the volumes of each cut and opens again with three parts and nothing said; with other volumes written into the first cut it opens with two parts, says "Cut 1 of 2 came out differently…", and both cuts stay stored | PASS | |
| Low, misplaced fields | recipe.test.ts: straight, divide, repair and base steps with `smoothSeam` or `cleanup` are refused, without them read | PASS | |

- Wrong-side skin of the two balls is asked to be exactly 0 by the tests as before, and is. The 16 strips were not swept again: nothing in this round changes whether a strip is filled or connected (the four strip tests pass).
- `npx tsc -p tsconfig.json --noEmit`: PASS. `npx eslint --max-warnings 0` on the changed files: PASS. `node tools/fold-changes.mjs --check`: PASS.
- `npx vitest run packages/mesh apps/web/src/split packages/render`: 33 files, 322 tests, PASS (151 s).
- `npx playwright test --project=chrome model-split clean-split` (port 5182), one whole pass on this commit: 38 of 38 passed (7.4 min).
- NOT TESTED: a real recipe kept by the app before 2026-12-21 that comes out otherwise (the Chrome test writes other volumes into a new one; the rod is tested in the geometry, not through the app); the assistant refusal with a real MCP client other than the test's; the owner's models; time of the wider search for the nearest triangle on a large model other than the 398,160 triangle test (limit 1.25 times, passes).

### Review 3 fixes (2026-12-21, automated)

- e2e/model-split.spec.ts "a kept cut that comes out differently holds back the cuts after it, and they stay stored", a box cut twice, in Chrome:
  - opened again as kept: three parts, nothing said, the stored cuts unchanged;
  - other volumes written into the first cut: two parts, the new words, both cuts stored with the first as it was written; the same on a second opening;
  - then a new cut: three parts, nothing said, the first cut stored with the volumes it has now; opened again: three parts, nothing said, stored cuts unchanged;
  - held back once more, then undo: no parts, nothing said, no cuts stored; opened again the same; cut again and opened again: two parts, nothing said. PASS.
  - The same test against the commit before (2608180): NOT RUN (its words differ, so it would fail at the first message; the fault is the one the review describes).
- apps/web/src/split/recipe.test.ts: `madeOtherwise` with and without `checked` (a step without volumes in a checked recipe is not held back, whatever `safer` says); `checked` is read back, and anything but 1 refused; damaged `made` is left out and the cuts stay. PASS.
- `npx tsc -p tsconfig.json --noEmit`: PASS. `npx eslint --max-warnings 0` on the changed files: PASS. `node tools/fold-changes.mjs --check`: PASS.
- `npx vitest run packages/mesh apps/web/src/split packages/render`: 33 files, 322 tests: 321 passed, 1 failed on time only while other agents ran tests on the same machine (hollow.test.ts "misses no hollow thinner than its cells in a large part" ran into its 120 s limit; not touched by this change). That file alone right after: 7 of 7 PASS (77 s).
- `npx playwright test --project=chrome model-split clean-split` (port 5182), one whole pass on this commit: 38 of 38 passed (11.7 min). After it only the test itself got one more step (a recipe from before, without volumes and without `checked`, made again in full: two parts, nothing said, and stored with both right away); that test alone again: PASS.
- NOT TESTED: a recipe from before (no volumes, no `checked`) held back by `safer` through the app, and its being kept after a new cut (the rod is tested in the geometry and the rule in recipe.test.ts; the Chrome test writes other volumes into a new recipe); `safer` carried over a try that fails (no test of its own); the words for more than one waiting cut, in Chrome.

### 2026-12-21 - Lead: CX-36 as merged brought in, Windows

- Conflicts in `model.ts` and `worker.ts` were the same lines on both sides; kept this branch's (it narrows the step and carries `cleanup` and `safer`).
- PASS - `npm run typecheck`, eslint on both files, `npx vitest run packages/mesh packages/render apps/web/src/split` 321 of 322 with other sessions' tests running on the machine; the one failure, `enhance.test.ts` "a ball of 90 000 triangles in under a second and a half" (1516 ms), passed alone (16 of 16).

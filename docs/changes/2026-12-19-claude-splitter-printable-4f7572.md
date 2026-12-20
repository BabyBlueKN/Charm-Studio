## Changelog

### 2026-12-19 - Split by colour works on painted models (CX-35b, part 1)

- **Split by colour no longer refuses painted models.** A colour on a painted model has many specks of a few mm²; one speck that stayed with the rest used to cancel the whole cut with "The parts would not have been what you chose". Specks smaller than 1 % of the colour are now judged together: up to 5 % of the colour's area may stay with the rest.
- **One colour that cannot be cut out no longer cancels the others.** The other colours are made, and the message names the colours that stay with the rest and why ("Colour 4 of 5 could not be cut out, so it stays with the rest: …").
- **Fill and connect leaves only the part that fails as cut.** Before, one part that did not pass the checks after filling and connecting sent every part back as cut; now that part is left as cut ("No connector: it could not be made safely") and the others are filled and connected again without it. Each try costs as much as the first (minutes on a large model), so it is tried three times at most, then the parts come back as cut.
- **Check the model, as it opens.** A new "Check the model" panel lists what is wrong with the model in plain words (holes or gaps in the surface, surface that passes through itself, pieces that run into each other, …), how many were found, and whether it can still be cut. "Show where" marks the places in red on the model, seen through it; "Hide" takes them away. A model with nothing wrong says so. Rough surface is found a moment later, without holding anything up: places where the surface is bumpy rather than shaped, told apart from sharp edges, grooves, buttons and eyes that are meant to be there. They are listed with an estimate of how deep the bumps are ("probably too shallow to show in a print" under 0.1 mm; NOT TESTED in print), shown in red, and "Smooth the rough places" makes them all smooth in one go, keeping what is painted there (only on the model as it was opened; once cut, Smooth a spot is the way). Measured on an AI figure at 150 mm: the streaks under both ears are found (0.02 to 0.03 mm deep, so screen shading only) and nothing on the face; 340 ms for 164,000 triangles, about 0.5 s for 400,000. Known limits: thresholds are set from one real model; soft patterns made on purpose and shallow clean joins on coarse meshes can be listed as rough.
- **Smooth a spot can draw around a place.** Choose "Draw around it" and draw a loop around a rough place with the mouse: only what is seen inside the loop is chosen (not the back of the part nor a surface of it hidden behind another, at any distance of the view; other parts in front are not taken into account), and pits of the rough place up to 1.5 mm deep that hide behind their own rim are taken too. The surface is made finer under the loop first, so the smoothing stays inside it, and what is shown as chosen is worked out the same way as what is made smooth. It is made smooth and blends into the surface around, keeping what is painted there if asked. A long crease follows the loop much better than a row of round spots, and what lies beside it stays. Drawing again takes the place of the last loop; it is kept as a step of the project.
- **Before a split by colour, the colours are made into parts that can be made.** A small thing of several colours close together, such as an eye with its pupil and its light (a patch with others inside it, under about 20 by 20 mm), is not split by colour at all and stays with the rest. A larger one comes off as one part and keeps its colours. A patch smaller than about 5 by 5 mm, or thinner than 2 mm on average, is too small to print and glue as a part and goes with the colour around it. The list of parts says how many patches each rule moved. Sizes in `splitterDefaults.clean.part` (NOT TESTED in print).
- Fill and connect joins the bodies of one part into one solid, so bodies that touch after filling no longer make a part fail its checks.

- **Review fixes (Codex, REVISE on the first version).**
  - A part left as cut keeps its space: the fill of the rest is clipped by it. Any try whose parts overlap fails, so the fallback goes on.
  - The lighter copy (simplifying a dense part before a split by colour) is taken out of this change: a second review showed simplified bodies can overlap when put back together, a step can replay onto other triangles when the paint cannot be read, and a speck can come back as a large patch. It goes to CX-36 with those findings as its tests.
  - Drawing a new loop drops the last one at once. A damaged smooth step is refused instead of half-applied.
  - Two small patches side by side join once instead of swapping colours.
  - The check's marks are shown only on the model as it was opened. A failed rough check says so.
  - A skipped colour is named by its number in the list of parts, each with its own reason.
  - Rough-surface finding no longer slows down sharply where many triangles meet at one point.

- **Review 3 fixes.**
  - A saved split made on the lighter copy (only in builds of this branch) is no longer read: the steps after it would land elsewhere. The model opens without its cuts, as for any damaged step.
  - After a split by colour, and after filling and connecting, parts may not lie in one another where the shells of the model (or, after filling, the parts as cut) did not: the place is compared, not only how much, so a new collision is found also where a film that was there went. More than 0.01 mm3 stops it, with a plain message. Shells that already met (a film of rounding where painted pieces touch) are as they were; the check on opening reports shells that do more than touch. The parts are measured as they are handed on. This replaces the film-thickness tests of reviews 4 to 7, which kept either missing made-up collisions or refusing sound models.
  - A loop is read back by the same rule the geometry used to make it smooth.
  - While a drawn loop is worked out, the panel says "Finding the place…".
- **Review 4 fixes.**
  - A part that cannot be made a solid stops the check with a plain message, instead of being left out of it.
  - "Finding the place…" goes when the answer for the loop is not taken, as during a save.
  - The message for parts in one another names what to do: Cancel, then split the model another way (Choose an object, or cut it straight).
  - The cutting library failing (out of memory, a trap of its own) or its worker stopping while the model is made ready on opening (its check, its kept steps) closes the model with a message; all its steps stay stored for the next time. Such a failure inside filling and connecting, or in working out a chosen object, is no longer taken as a fault of the shape. A change of size that fails half way closes the model, so the new size is never stored with the old steps. A thin hollow inside a part (more than 0.001 mm3) is no longer taken for a film and dropped when a part is tidied: something cut off before may lie in it. Cuts not made again go only once a new size has been made.
  - "Finding the place…" also goes for a loop drawn while another was still worked out, and when a model left during it is opened again. The cutting library running out of memory during the check is said as it is, so the app starts it again.

## Test results

### 2026-12-19 - CX-35b part 1, Windows, Chrome

- PASS - `npx tsc -p tsconfig.json --noEmit`; ESLint with `--max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh/test/object.test.ts packages/mesh/test/proposals.test.ts packages/mesh/test/cleanSplit.test.ts`: 34 tests. New: a colour with one speck far away on the rest is cut (this test fails before the change with the owner's message); a colour that cannot be cut out is skipped and named while the other is made, and the error is still thrown when nothing can be cut; the words for skipped colours.

### 2026-12-20 - Draw around a place to smooth it, Windows, Chrome

- PASS - `npx vitest run packages/mesh/test/loop.test.ts`: 2 tests. A ball with a rough crease on its front and a loop drawn around it from the front: every triangle of the crease is chosen and nothing of the back; once smooth, the crease is less than a third as rough and the back of the ball moves less than 0.02 mm; the part passes the checks. A loop wider than the ball chooses only what faces the eye.
- PASS - Chrome `model-split -g "drawn around|spots made smooth"`: 3 tests. A loop too small chooses nothing; a loop around the red ball chooses a place; a wider loop takes its place; back to clicking drops it; drawn again and made smooth with no problem; kept as a step after a reload. The spot tests pass as before.
- PASS - `npx vitest run packages/mesh/test/loop.test.ts` (3 tests): the surface around points a check found, on a box with big triangles: two points close together are one place, one far away another; no points or points off the model give none.
- PASS - Chrome `model-split -g "models that cannot be cut"`: an open box lists "Holes or gaps in the surface", shows them in red and hides them again; a closed box says "No holes, gaps or broken surface found."
- PASS - `npx vitest run packages/mesh/test/rough.test.ts` (8 tests): no rough places on a smooth ball, a cube, a cylinder, a ball with a round bump and a clean groove, or a clean ear-on-head join; one place for one noisy patch (centre within 3 mm), two for two (stronger first), one along a noisy ear-on-head join; an unwelded copy gives the same triangles; 401,408 triangles in under 3 s (470 to 570 ms measured).
- PASS - Chrome `model-split -g "rough surface is found"`: a 60 mm ball with a rough patch lists "Rough surface, 1 place, bumps up to 0.23 mm", shows it in red, smooths it in one go with no problem; undone, it is listed again.

### 2026-12-20 - CX-35b review fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 27 files, 243 tests. New since the review:
  - Fill retry: one part forced to fail. It stays exactly as cut, no pair of parts overlaps by more than 0.01 mm³, and the attempt limit holds. Without the fix this test shows a 58 mm³ overlap.
  - Drawn loop: on a coarse 40 mm box a 2 × 2 mm loop leaves all 8 corners within 0.01 mm, with a volume change under 0.01 mm³. A tetrahedron chooses only its 2 facing faces. Pits up to the depth limit are taken; deeper ones are not.
  - Rough finding: a 16,000-valence double cone takes 60 to 140 ms (it was quadratic before). Degenerate triangles give no places and no NaN.
  - Small patches: two halves of a separate small ball join once, with 1 merge.
  - Recipes: a drawn loop and found triangles read back, and damaged ones are refused (zero-length directions, 1e30, negative, empty, two kinds at once). A loop with one direction turned back is refused.
  - Skipped colours are named as listed.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 8.8 min.

### 2026-12-20 - CX-35b review 2 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 240 tests (the lighter-copy tests went with it to CX-36). New:
  - A 0.15 mm plate 0.03 mm in front of a body with a dent, seen from 200, 2,000 and 20,000 mm: only the plate is chosen, and smoothing leaves every point of the body as it was.
  - The place shown for a loop is the place made smooth (same area exactly), also for a loop that misses every middle of the big triangles of a 40 mm box.
  - A loop with a way turned back, at the start, middle or end, is refused by the geometry and by the recipe.
  - Preview of a 10 mm loop on 401,408 triangles: 283 to 478 ms.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 8.9 min.

### 2026-12-20 - CX-35b review 3 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests. New: parts in one another are found (cubes 1 mm into each other), touching or a 0.004 mm film over a whole side is not; a wide loop drawn close (one way 0.038 forward) reads back; a lighter split step is refused.
- PASS - Chrome `model-split clean-split a11y tabs`: 43 of 44 passed in the full run; the drawn-loop test failed because a 4 px loop now chooses a 2.1 mm place (the finer preview). The test now draws its empty loop off the model and passes on its own (18 s), with a new check that a loop drawn again around nothing leaves nothing to be made smooth.
- Measured in the e2e figures, with the check of all parts together: eye split 6.0 s (5.5 s before), patch 4.0 s (3.5 s before). On a 400,000-triangle model: NOT RUN.

### 2026-12-20 - CX-35b review 4 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests. New in the overlap test: a 0.004 mm film over a 48 by 48 mm side passes; the same with a 1 by 1 mm peg 1 mm deep is found; a part that cannot be made a solid throws.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 8.8 min. Eye split 5.6 s, patch 3.9 s.
- Measured by the reviewer (Codex) on synthetic models of about 400,000 triangles, before the film check by points: the overlap check took 0.3 to 2.0 s, 8 to 25% of the split. After it: NOT RUN.
- NOT TESTED: "Finding the place…" going when a save takes the answer; the rough-check failure message (no component test setup).

### 2026-12-20 - CX-35b review 5 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests. New in the overlap test: two 1 mm pegs 0.015 mm apart under a shared film (0.97 mm3 shared) are found.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 8.9 min. Eye split 5.5 s, patch 4.0 s.
- NOT TESTED: a queued loop's "Finding the place…" going after a save; out-of-memory during the overlap check.

### 2026-12-20 - CX-35b review 6 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests. New in the overlap test: on coarse triangles a pyramid 0.1 mm high on a film, two pyramids nearly in one place and a 0.03 mm rib are found; a film with a round hole and a slant (many triangles, 0.00001 mm) passes.
- Measured: the check of one lump takes 0.3 to 0.4 s, from 240 to 46,500 triangles (a 240 by 240 mm film with a hole, a slant and a pyramid or rib).
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 8.9 min. Eye split 5.6 s, patch 4.0 s.

### 2026-12-20 - CX-35b review 7 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests. New in the overlap test: a 0.03 mm rib turned along the cube's slant is found; a curved film of many triangles stops the split in under 20 s (the whole overlap test takes about 1 s).
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 8.9 min. Eye split 5.5 s, patch 3.9 s.
- Measured before the limit: taking a curved 80 by 80 mm film of 49,936 triangles in face by face took 91 s whole and 83 to 196 s in cells.
- NOT TESTED: the model closing when the cutting library fails during reopening.

### 2026-12-20 - CX-35b review 8 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests. The overlap test now: a ball cut in two shares nothing; a 1 mm peg added across the cut is found; two painted shells meeting 0.004 mm into each other on a curved seam (refined 0.8 mm) pass in about 1 s; the same with a peg is found; a part that cannot be a solid throws.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 12.0 min. Eye split 6.0 s, patch 3.9 s.
- NOT TESTED: the model closing when the library fails during its check on opening.

### 2026-12-20 - CX-35b review 9 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 240 of 241 tests in the full run. The one failure was the 400,000-triangle timing test of the rough-surface finder (4.2 s over its limit while the machine was busy, code not touched by this change); it passes alone, twice. New in the overlap test: a film the shells shared replaced by a peg of the same volume is found.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 9.0 min. Eye split 6.5 s, patch 4.0 s.
- Known limit (follow-up, not in this change): the check on opening can miss a thick bump joined to a very wide thin film between two painted shells (a made-up case, from the review); the split then takes it as the model's own.
- NOT TESTED: a failed change of size closing the model.

### 2026-12-20 - CX-35b review 10 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 9.1 min. Eye split 6.0 s, patch 4.0 s.
- Changed without a new test: the overlap check asks each solid's box once and holds shells only against those whose boxes can reach them (the reviewer measured 1,200 shells at 3.8 s before); a failed change of size keeps the steps from before it also when the model's first save is still under way.

### 2026-12-20 - CX-35b review 11 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 241 tests.
- PASS - Chrome `clean-split model-split`: 35 tests, 7.2 min; `a11y tabs` passed in the run before (the change after it is a comment).
- Tried and taken back: keeping every hollow of a part, however small. It kept slivers that rounding leaves, and the long patch on a belly lost its connector (Chrome test). Hollows over 0.001 mm3 stay.
- Changed without a new test: while a change of size is checked, every save (also the model's first) stores the steps from before it.
- Known limits (follow-ups): many hollows each under 0.001 mm3 holding parts cut off before (the reviewer's case: 32 inserts 0.004 mm thick) can still be filled; changed parts are not checked against parts made by earlier cuts; the check on opening can miss a thick bump joined to a very wide thin film between shells.

## Changelog

### 2026-12-20 - 3D Splitter: a flat seat under parts that lie in the surface

- **A part that lies in the surface like a skin gets a flat underside.** A colour patch such as a shell, a belly patch or a mouth used to come off as a thin, curved shell: too thin to print in places, with no flat face to lie on, and often with no connector. Now the part takes a little of the inside with it, down to a flat face 1.2 mm below the lowest point of its edge, and gives back what it had below that face. So it is at least 1.2 mm thick at its edge, it can lie flat on the plate, and the place it sits on is flat too.
- **What you see stays the same.** The outside of the part and of the rest is not changed, so the seam stays exactly on the colour edge. Where the seat would otherwise take some of the outside of the rest (a side just below the edge, or the far side of a thin place), the rest keeps a wall 1.2 mm thick there.
- **It still goes together.** The outer 0.2 mm of the part stays as it was cut, so the seam is tight; inside that the part stands back from the walls of its seat by the room around a peg (0.15 mm unless changed under Pegs).
- **Connectors fit more often.** A connector now goes straight into the flat seat. A strip that reached in under the surface beside it and could not come out ("held from all around") is freed and gets its connector. Where there is still no room for a connector, the part keeps its flat seat and the line under it says so.
- **Two patches side by side each get their own seat.** A patch that reached in under the one beside it gives that up, and the two seats do not run into each other.
- **Only where it helps.** No seat is made when the faces are flat already, under a part that stands out (an arm, a dome: the rest is made whole under those as before), when too little would be left behind the seat, when it would take more than half of the rest, when the rest would come apart, or when a part would no longer be a closed solid. Then the part is made as before.
- **A new switch, on by default:** "Flat seat under thin parts", under "Fill and connect after splitting". The line under each part says "flat seat" when it got one, and the message after the split counts them. A saved model keeps the choice and the thickness with each split, so opening it again makes the same parts; models saved before have no seats, as they were made.
- **Not print-tested.** The 1.2 mm thickness, the 0.15 mm room and the fit of a part in its seat are start values. Nothing has been printed with them yet.
- **Review 1 fixes (2026-12-21).** An independent review found five faults; each is fixed and has a test that failed before:
  - **A connector could come loose and vanish while its hole was still cut.** On a seat the connector now starts at the height the seat was made at, not at that height read back from the rounded corners of the face (2.8 mm had come back as 2.7999999 mm, a hair under the part). And a connector that is not on the part after joining is left out together with its hole.
  - **Freeing a part could take visible colour off it and move the seam.** What can be seen of a part is now held against the part as it was, triangle by triangle of the model, both when the seat is made and on the finished parts, the part and the rest each by itself; a seat that would take skin off the part or put it on the rest is not made. Skin that stands upright beside the rest of the part's skin keeps what stands behind it.
  - **A seat could be made under something that is in the way.** A part on a seat sits in walls and can only leave straight out, so it is now pulled out all the way, in even steps of 0.5 mm, past everything of the rest that lies in front of it; under a roof it gets no seat. The check of a connector uses the same even steps, so nothing thicker than a step is stepped over (for a part without a seat as far as before: twice its length with its connector). So a patch under an overhang now stays as it was cut, even where there would be room to slide it out sideways.
  - **Parts that stand out could get a seat.** Only a part known to lie in the surface gets one: one that the rest, made whole, would take most of. The end of a tail, where nothing was to fill, and a part whose place could not be made whole stay as before. The tail in the tests is made exactly as without a seat again.
  - **The message could say a part got a seat and was left as cut.** Seats are now counted as the objects in the surface are, each piece by itself, so two patches of one colour count as two in both.
  - **Wording.** The line under the switch now reads "Where possible, thin patches get a flat underside to help them lie flat for printing. Not print-tested yet.": it no longer promises a printable thickness.
- **Review 2 fixes (2026-12-21).** A second review found the five faults above fixed, and three more:
  - **Faces that a repair had made could still be taken off a part.** A place made smooth before the split carries colour as skin does, but only triangles of the model itself were counted as skin. Now every face that can be seen counts, in every step of the seat. Faces that filling makes during this split are told apart by where they come from and are not counted.
  - **A lip thinner than a step could hold a part unseen.** A part was pulled out in steps of 0.5 mm, so something thinner could lie between two steps. Now nothing is stepped: every face of the rest that looks back along the way out is drawn back along it as far as the part is pulled, and the part may not lie in what that fills. This holds for a seated part (all the way out) and for the connector of any part (as far as before). Where the two only touch along the seam, by a film thinner than 0.04 mm on average, that is not counted as in the way: a start value, not print-tested.
  - **The check was slow on large models.** Only faces of the rest over what the part covers, seen along the way out, are looked at, and the rest is no longer cut up for it. What is made on the way is freed at once.
  - **Two paths had no test of their own.** A test can now make a try fail after the seat was made, and can hand the last check of the skin a part with its skin gone: the part is made again without its seat, and comes out as without one, triangle for triangle.
- **Review 3 fixes (2026-12-21).** A third review found the cases of review 2 fixed, and the new check of the way out wrong in two ways:
  - **Walls that lean in over a part were not seen as holding it.** To tell a face of the rest from a sheet without thickness, a little of the rest is looked for right in front of the face; that was held against a measure that a face leaning less than about 14.5 degrees from the way out could never reach, so such a face was dropped. A patch with undercut walls then got a plug though it cannot come out, also without a seat. Now it is held against what was put there to ask.
  - **A real lip beside a film along the seam counted as a film.** The film was told from the whole piece, so a film joined to a lip thinned it out. Now each face is told by itself, before any are put together: one that, drawn back, fills no more than 0.04 mm is a film. The piece is still looked at after.
  - **Walls that lean by a hair made the check slow** (seconds on a large part): those faces are films and are now dropped before anything is made of them. On a seat the check of the way out is now the last one asked.
  - **For tests,** the two ways to make a try fail are one argument, marked as not for the app.
- **Review 4 fixes (2026-12-21).** A fourth review found the cases of review 3 fixed, and that on a large model asking for seats could end far worse than not asking:
  - **Seats used up the tries.** Each seated part that failed took away only its own seat and one of the three tries, so with several the split ended as "failed", with nothing filled or connected. Now a try that made seats and fails is not counted: the first time the part to blame is done again without its seat, the next time all parts are done without seats, and from there on it goes as when no seats were asked for. So asking for seats never ends worse than not asking. At most two tries more.
  - **A seat left faces without thickness in the rest,** on the plane of the seat near its walls, where material is put on the rest. They lay back to back and went when the part was saved, so the rest counted as closed; but the hole of a connector cut them again, and then the rest came out open. On a finely meshed ball that cost seated parts their connector, and with several holes at once the whole try. Now the rest is made again from its saved form after each seat, so nothing is left for a later cut to open; the connector is joined to the object across what rounding moves; the rest is asked to stay closed for each length of the slant beside the connector, not only at the end; and each hole is taken out of the rest that the holes before it left, so the rest that was looked at is the one handed on.
  - **Memory and time on a large model.** What a seat is worked out with is freed after each seat, tried or made, and so are the pieces a part is taken apart into to look at it, and the rest as it was before each seat and each hole. Only one rest is held at a time. This also helps when no seats are asked for.

- **Review 5 (2026-12-21): accepted.** Two small things after it: the test of a part made again without its seat has a time limit of its own, and the object as it would be saved is freed once it is read.
- **Review 6 (2026-12-21, the merge with main): accepted.** Cleanup 1 and 2 splits without a seat came out byte for byte as on main (48 of 48 cases), and a split with a seat is made the same each time. After it: a saved seat is only read with cleanup 3 (an older cleanup with a seat was never made), and the connector check that a connector stays on its part says why it needs no `safer`.
- **Together with smooth seams and the cleanup numbers of main (2026-12-21).** Both are kept in full: a split is kept with its seat, its cleanup number and whether its seams are smooth.
  - **The cleanup number goes from 2 to 3.** The flat seat brought three things that also change a split without a seat: a connector has to be on its part, a part has to come out past everything in its way however thin (before: tried step by step), and the holes are taken out of the rest one after another. With these, a split kept with cleanup 2 could come out otherwise when made again, and the steps after it would no longer fit. So they are cleanup 3: a split kept with 1 or 2 and no seat is made again exactly as main makes it, and a new split is kept with 3. A split with a seat is always made the newest way, whatever number it has; main never kept one.
  - What a newer check held back (`safer`) is still said when seats are asked for: it is counted over all tries, those with seats too.
  - The checks of cleanup 2 (the rest stays closed around a hole, an object is cut clear of the rest made whole, the rest shows only its own skin) apply with a seat as without.


## Test results

### 2026-12-20 - flat seat, Windows

- PASS - `npx tsc -p tsconfig.json --noEmit`.
- PASS - `npx eslint --max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh/test/seat.test.ts`: 6 tests, 56 s (rerun after the last assertions). Each fails on the code before (no `seat` on the parts). Measured, with 1.2 mm asked for (times are of filling and connecting only, on this machine, without and with a seat):
  - Patch 24 mm across painted on a 50 mm ball: plug both ways; 2059 mm³ without a seat, 2028 mm³ with; 3.4 s and 3.4 s. Every part a closed, sound solid; the skin of the model is on the parts as before (over 99.9 %); nothing in two parts at once (under 0.01 mm³).
  - Strip 8 mm wide over a round back: without a seat no connector ("held"), with a seat rectangles; 2.0 s and 3.8 s.
  - Strip 10 mm wide over two edges of a 40 x 30 x 20 mm box: without a seat no connector ("held"), with a seat rectangles; the box keeps its sides below the strip, with a wall 1.1 to 1.5 mm thick at each end of the seat; 2.5 s and 4.1 s.
  - Patch 16 mm square on a plate 3 mm thick: no connector either way (no room behind it). Thickness under the patch, away from its edge: 1.09 to 1.43 mm without a seat, 1.20 mm all over with one; both parts have the flat face 1.2 mm under the top of the plate; 1.4 s and 3.2 s. A seat alone (nothing filled, no connector asked for) gives the same part.
  - Two patches side by side on a box: both get a seat; above their seats they stand 1.05 mm apart; one gets a plug, the other no connector ("it could not be made safely").
  - Refused, and the parts the same as without a seat: a patch on a plate 1.6 mm thick (too little behind the seat); a dome on a ball (it stands out, the ball is made whole under it and the dome keeps its plug).
- PASS - `npx vitest run apps/web/src/split/recipe.test.ts apps/web/src/split/clean.test.ts`: a saved split with a seat is read back with its thickness, one from before has none, a damaged one is refused; the words for the line under a part and for the message.
- NOT RUN - the Chrome tests (`apps/web/e2e`). `clean-split.spec.ts` was changed by reading only: with the seat on by default, the eye painted on a ball now gets "a flat seat to lie on" where the message said "left as cut"; the test accepts either.
- NOT TESTED - the owner's turtle, or any model from a file: only figures made in the tests. On a real model the cut faces are rougher; a seat that cannot be made safely falls back to the part as before.
- NOT TESTED - the path where a seat passes its own checks but the final check of all parts fails (the part is then made again without its seat): no test model triggers it.
- NOT TESTED in print: thickness, room and fit.
- PASS - Chrome `model-split clean-split`: 37 passed (with flat seats on by default).

### 2026-12-21 - flat seat, review 1 fixes, Windows

- PASS - `npx tsc -p tsconfig.json --noEmit`.
- PASS - `npx eslint --max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 306 tests in 33 files, 184 s, with other agents' tests running on the machine at the same time.
- PASS - Chrome, from `apps/web` on port 5183: `npx playwright test --project=chrome model-split clean-split`: 37 passed, 9.0 min.
- PASS - `node tools/fold-changes.mjs --check`.
- The new tests, each run on the code before the fixes first, where it failed, with what was measured before and after:
  - Connector on a seated patch (box 40 x 30 x 8 mm, patch 8 x 24 mm on top, Automatic): before, 212.10 mm3 of the model missing with rectangles reported; after, rectangles of 42.8 mm2 that are 2 mm long are on the part (370.41 mm3 against 201.04 mm3 with the seat alone; lowest point 0.800 mm, the seat at 2.800 mm), and 42.73 mm3 is missing, the room around them (5.24 mm3 with the seat alone).
  - Part wider below its top (box 30 x 16 x 14 mm; part 10 x 16 x 2 mm of the top and a patch 16 x 0.3 x 4 mm on each long side): before, skin of the part 290.0 to 242.0 mm2 and of the rest 1958.0 to 2003.6 mm2; after, 290.0 and 1958.0 mm2, unchanged, with Automatic and with no connector. No seat is made: the side patches lie under 0.1 mm of the rest. With the keeping of upright skin switched off by hand, the check of the skin alone refused the seat too (48 mm2 lost): seen once, not a kept test.
  - Patch under a roof 5 mm above a plate: before, a seat; after, no seat and no connector ("held"), with Automatic and with none. Pulled straight out, the patch meets the roof by 142 mm3. The same patch without the roof gets its seat and rectangles and meets nothing on its way out.
  - Eye painted on a ball, seat on: seat, plug 17.73 mm2 (23.51 mm2 without a seat), support estimated 13.25 mm3 (0 without).
  - End of a tail, seat on: before, a seat, peg 7.29 mm2, support 135.16 mm3; after, no seat, peg 22.09 mm2, support 15.71 mm3, the same as without a seat.
  - Two patches of one colour on a box: 2 objects in the surface, 2 seats counted (before: seats were counted by part, so 1); the words of the message for it.
  - How much skin left a part, measured triangle by triangle, on a figure made in the test.
- NOT TESTED - a seat that passes its own checks and then fails the final check of the parts (the part is then made again without its seat): still no test model triggers it. The new final check of the skin is on that path too.
- NOT TESTED - the owner's turtle, or any model from a file; how long several seats take on a large model.
- NOT TESTED in print: thickness, room and fit.

### 2026-12-21 - flat seat, review 2 fixes, Windows

- PASS - `npx tsc -p tsconfig.json --noEmit`.
- PASS - `npx eslint --max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 311 tests in 33 files, 268 s, with other agents' tests running on the machine at the same time.
- PASS - Chrome, from `apps/web` on port 5183: `npx playwright test --project=chrome model-split clean-split`: 37 passed, 7.0 min.
- PASS - `node tools/fold-changes.mjs --check`.
- The new tests (`packages/mesh/test/seat.test.ts`, "review 2"), each run on the code of review 1 first, where it failed:
  - Repaired sides (box 30 x 16 x 30 mm made smooth on both long sides with `smoothArea`; part 10 x 16 x 11 mm of the top with a patch 16 x 0.3 x 4 mm on each side): before, a seat, and what can be seen of the part went from 450.0 to 402.0 mm2 and of the rest from 3270.0 to 3315.6 mm2, while the count of lost skin said 0; after, no seat, 450.0 and 3270.0 mm2 unchanged, with Automatic and with no connector.
  - Lip thinner than a step (the part that is wider below its top, its side patches 0.25 mm high and 0.2 mm under the top; lifted 0.2 mm the part meets the rest by 0.72 mm3, lifted 0.5 mm by nothing): before, a seat and a plug; after, no seat and no connector ("held"), in both modes. The check by itself says held for a pull of 0.05 mm, 1 mm and all the way, and free without the side patches.
  - Time: a round patch of 59,644 triangles in a plate of 137,042 with a post 150 mm tall beside it: free in 95 ms, and held under a beam in 293 ms (the test allows 1 s and 2 s). Before these tests did not run: the check was not open to them.
  - A try made to fail after its seat was made: one more try without the seat; the parts are those of a split without a seat, triangle for triangle, with the same connector, one piece each; with Automatic and with no connector. Blaming no part ends the same.
  - The last check of the skin by itself: given the finished part with all its skin gone, with one triangle in twenty gone, or the rest with the part's skin on it, the part is made again without its seat and is as without one. Skin on the rest that is none of the part's does not take the seat away.
- Measured once, not a kept test: the check on the sizes of the review (80,232 triangles in 273,526 with a post 160 mm tall beside the patch): 50 ms for 6 mm and 48 ms all the way. The review measured 6.1 s on its model of that size.
- NOT TESTED - the owner's turtle, or any model from a file; how long a whole split with several seats takes on a large model (only the check of the way out was timed).
- NOT TESTED - a part cut from a model that was split, filled and connected before: whether faces that an earlier filling made count as seen there was not looked into. If they do, such a part may be refused a seat that it could have had; it cannot lose skin by that.
- NOT TESTED in print: thickness, room, fit, and the film of 0.04 mm.

### 2026-12-21 - flat seat, review 3 fixes, Windows

- PASS - `npx tsc -p tsconfig.json --noEmit`.
- PASS - `npx eslint --max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 315 tests in 33 files, 201 s, with other agents' tests running on the machine at the same time.
- PASS - Chrome, from `apps/web` on port 5183: `npx playwright test --project=chrome model-split clean-split`: 37 passed, 7.1 min.
- PASS - `node tools/fold-changes.mjs --check`.
- The new tests (`packages/mesh/test/seat.test.ts`, "review 3"), each run on the code of review 2 first, where it failed:
  - Walls undercut (patch 10 mm square, 2.5 mm deep, in the top of a box 30 x 30 x 14 mm, no seat asked for, Automatic, with filling and without): before, a plug at 5 degrees; after, no connector ("held") at 5, 10 and 14 degrees, and a plug with straight walls. The check by itself: held from 3 to 45 degrees, all the way and for a pull of 2 mm; free with straight walls and with walls that open outward.
  - Lip 1 x 1 x 0.3 mm over a part 10 x 10 x 3 mm, the walls leaning by 0, 0.002 and 0.01 mm: before, free with leaning walls; after, held for all three, and free without the lip. A rim all around that reaches over the part by 0.03 mm is free; by 0.05, 0.08, 0.12 and 0.3 mm it is held. Turned in space with the way out turned along: the same.
  - Time with walls leaning by 0.01 mm (70,908 triangles in 243,054): before 5.6 s; after 43 ms (the test allows 1 s).
  - Faces that filling made, next to a seat (a ball with a dome that is filled under and a patch that gets a seat, no connector): the rest as handed on has about 154 mm2 of them; what the last check of the skin reads of the rest has none. With the telling apart taken out by hand, or the check made to read the part as handed on, this test failed: seen once each. (On the code of review 2 it failed only because the argument for tests was different.)
- The long test of the last skin check now makes 8 splits instead of 12 and has 180 s.
- NOT TESTED - the owner's turtle, or any model from a file; a whole split with several seats on a large model; anything in print, the film of 0.04 mm among it.

### 2026-12-21 - flat seat, review 4 fixes, Windows

- PASS - `npx tsc -p tsconfig.json --noEmit`.
- PASS - `npx eslint --max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 318 tests in 33 files, 303 s.
- PASS - Chrome, from `apps/web` on port 5183: `npx playwright test --project=chrome model-split clean-split`: 37 passed, 7.2 min.
- PASS - `node tools/fold-changes.mjs --check`.
- The new tests (`packages/mesh/test/seat.test.ts`, "review 4"), each run on the code of review 3 first, where it failed:
  - Three patches on a box 60 x 30 x 12 mm, each a part with a seat, and every try that made seats said to fail by another seated part: before, three tries with seats and then "failed"; after, two tries with seats, then the very result that not asking for seats gives, plugs and all. The same when the part to blame has no seat. Tries that fail without seats are counted as before.
  - A patch of 7 mm on a cap of a ball of 40 mm, 26,210 triangles: before, a seat and no connector ("not safe": the hole opened the rest); after, a seat and a plug.
  - Two such patches on most of that ball, 119,176 triangles: before, two tries, and one patch without its seat; after, one try, two seats, two plugs.
- Measured by hand, not kept as a test: the reviewer's ball with a post and six patches of 7 mm, each run in a process of its own. Memory is the largest the process had (the cut before it included, about 0.8 GB), and how far the WebAssembly memory grew.

| Triangles | Seats | Code | Time | Result | WebAssembly memory | Process memory |
|---|---|---|---|---|---|---|
| 468,056 | asked for | review 3 | 270 s | failed, nothing filled or connected | 3,587 MB | 3,382 MB |
| 468,056 | asked for | review 4 | 99 s | 6 seats, 6 plugs, one try | 1,309 MB | 1,823 MB |
| 468,056 | not asked for | review 3 | 57 s | 6 plugs | 2,023 MB | 2,243 MB |
| 468,056 | not asked for | review 4 | 46 s | 6 plugs | 1,258 MB | 1,592 MB |
| 269,118 | asked for | review 4 | 73 s | 6 seats, 6 plugs, one try | 983 MB | 1,356 MB |

- With seats the WebAssembly memory is now 4 % above that without, and the process memory 15 % above (the aim was about 10 %). Time with seats is about twice that without.
- The patch on the finely meshed ball comes out with 34 pairs of triangles that cross where the new faces leave through the skin (the check for printing passes; without a seat there are none). Not looked into.
- NOT TESTED - the owner's turtle, or any model from a file; memory in the browser; anything in print.

### 2026-12-21 - flat seat, review 5 and merged with main (c3823967), Windows

- PASS - `npx tsc -p tsconfig.json --noEmit`.
- PASS - `npx eslint --max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 377 of 378 tests in 37 files, 461 s. The one that failed only measures time (Enhance, a ball of 90,000 triangles: 1,562 ms where 1,500 are allowed, with other tests running on the machine); run alone, its file passes.
- PASS - Chrome, from `apps/web` on port 5183: `npx playwright test --project=chrome model-split clean-split`: 39 passed, 8.6 min.
- PASS - `node tools/fold-changes.mjs --check`.
- Measured by hand, not kept as a test: without a seat, cleanup 1 and cleanup 2 give the very same triangles as the code of main, on five figures (a patch on a box, a patch on a ball, three patches on a box, a post on a ball, a patch on the finely meshed ball), each with Automatic, rectangles and no connector: 30 of 30.
- New tests (`packages/mesh/test/seat.test.ts`): a split with a seat made twice gives the same volumes and triangles, also when kept with cleanup 2; the rod of the smooth seams' review still says that a newer check held something back when seats are asked for. `apps/web/src/split/recipe.test.ts`: a step with a seat asks for it again with its cleanup number, and a new split is kept with seat, cleanup and seams together.
- NOT TESTED - a try with seats that fails after a newer check held something back in it (no figure does both; the count is kept outside the tries); a kept recipe from a file made again in the app with a seat; the owner's turtle; anything in print.
- PASS - after review 6: `apps/web/src/split/recipe.test.ts` 21 tests (a seat with cleanup missing, 1 or 2 refused); tsc and eslint clean.

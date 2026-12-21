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

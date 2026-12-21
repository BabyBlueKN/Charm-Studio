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

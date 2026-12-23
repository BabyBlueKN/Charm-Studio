## Changelog

### 2026-12-22 - Fewer support marks where they show, and a choice of seam for a shell (CX-42)

- **A part of a split is laid another way when that leaves clearly fewer support marks where they show.** The way that needs least support stays the usual one. Another is taken when at least a third and 10 mm² of the marks go by the app's estimate; less than that it cannot tell from a slicer's own spread. Until now support inside a joint counted like support on a face. Now 1 mm² of finished surface counts 20 times as much as 1 mm² of a face that is hidden once the parts are glued, support is counted as a slicer lays it (from 59° from upright, and not in a groove narrower than 1 mm), and height counts too. On two real figures no part has more marks in Bambu Studio than before; the worst one, a body, has 612 instead of 2066 mm².
- **The seam of a shell can lie in two places.** In the groove where the rim meets the body it is hardest to see, and there it stays unless you choose otherwise. But a rim that is a round bead curls under between that groove and its widest line, and rests on support there. So the plan of Split it for me offers a second seam, on the line where the rim is widest, like the line where two halves of a mould meet. The strip that curls under then stays on the body.
- The choice is only shown when it helps by the app's own estimate: at least 100 mm² and half of the marks go, the seam moves 12 mm at most, and at most a quarter of the shell's surface changes sides. It says what differs: how much that shows is touched by support, and how many main colours the body has, as the strip keeps the colours of the rim. A lid with a flat back, a hat with a wide underside and two round halves have no choice.
- The picture of the plan and See inside follow the seam that is chosen. The cut keeps its line in the steps of the split, so undo, redo and opening it another day bring it back. An assistant can read the choice and set it, like the other choices of the plan.
- When the cut cannot be made on the rim it is made in the groove, and flat after that. A message says so.
- **The plan and the list under "On the plate" say what support touches**: how much of the surface that shows, and how much that is hidden when the parts are together. An assistant gets the first number too.
- Fixed on the way: the plan coloured a shell as its flat plane would cut it, with grey patches on the rim and a bite out of the body, and not as it comes off along its rim.
- Splits saved before are cut exactly as before: a saved cut has its own line, and how a cut is made along a line is unchanged, so no new cleanup number is needed. Their parts can lie another way on the plate, since that is worked out from the shape each time.
- New: `packages/mesh/src/clearRim.ts`, `apps/web/src/split/shellSeam.ts` and `layWords.ts`; sizes in `splitterDefaults.edgeCut.clear` and `splitterDefaults.layWay`. NOT TESTED in print.

## Test results

### 2026-12-23 - CX-42, Windows, Node, Chrome and Bambu Studio

Two real figures, 150 mm high (private, not in the repository): a turtle in 11 parts and a second figure in 13. Every part was sliced on its own by Bambu Studio on the command line, lying as the app lays it, with its peg holes as the app saves it: A1, 0.4 mm nozzle, 0.20 mm Standard, PLA Basic, automatic tree support, one colour. "Marks" is surface that shows and has support right below it in the G-code; "hidden" is the same on cut faces. Marks / hidden in mm², then weight and time:

| Part | Before | Now, seam in the groove (usual) | Now, seam on the rim (choice) |
| --- | --- | --- | --- |
| Turtle, shell | 223 / 68, 71.1 g, 2 h 36 min | the same | 94 / 501, 69.0 g, 2 h 50 min |
| Turtle, body | 52 / 18, 65.1 g, 2 h 14 min | the same | 29 / 4, 73.7 g, 2 h 31 min |
| Turtle, head | 27 / 93, 48.2 g, 1 h 33 min | the same | 28 / 88, 48.2 g, 1 h 34 min |
| Turtle, tail | 79 / 0, 17.1 g, 48 min | the same | the same |
| Turtle, one leg | 3 / 0, 8.7 g, 38 min | the same | the same |
| Turtle, other leg, both arms, mouth, both eyes | 0 / at most 11 | the same | 0 / at most 22 |
| **Turtle, all 11 parts** | **383 marks** | **383 marks** | **233 marks** |
| Second figure, body | 2066 / 157, 111.1 g, 4 h 29 min | 612 / 382, 112.2 g, 4 h 14 min | no shell |
| Second figure, underside | 237 / 39, 7.9 g, 38 min | 60 / 276, 9.5 g, 46 min | |
| Second figure, tip of the tail | 84 / 0, 7.0 g, 35 min | 27 / 0, 7.2 g, 35 min | |
| Second figure, belly, mouth, both eyes, six claws | 0 / at most 3 | the same | |

- **No part has more marks than before.** With the seam in the groove the turtle comes out as before, points, triangles and way up. What the new way up wins there is only seen without pegs: the head has 28 instead of 427 mm² then, as the old rule laid it badly without its peg holes; all 11 parts 387 instead of 785, and 248 with the seam on the rim. The second figure gets no pegs; its cut is the same too, only the three parts named lie another way.
- An earlier version of this branch always took the way with fewest marks by the estimate. The turtle's shell with its peg hole then had 272 mm² in the slicer instead of 223, so the rule was changed to ask for a clear win.
- The numbers in an earlier version of this note (13 mm² for the shell) were wrong: the reader missed that Bambu Studio turns a part on the plate. All of the above was read with that corrected; as a check, the outer walls in the G-code lie 0.21 mm inside the model, as they should.
- In their colours (sliced for an A1 without peg holes, with what is flushed; colours grouped by a script, so approximate), shell and body together: 1034 changes of filament, 372 g, 30 h 30 min with the seam in the groove, before and now; 942 changes, 369 g, 28 h 59 min with it on the rim. There the body prints in four colours instead of three, as it keeps a strip of the rim, and takes 2 h 45 min longer; the shell takes 4 h 16 min less. (The plan counts the main colours by the skin they cover, and says 2 and 4.)
- The app's estimate for the finished shell is 267 mm² in the groove and 62 on the rim, the slicer says 223 and 94; the plan, which judges the skin before the cut, says 229 and 113. Over 33 slices of these parts the estimate put 53 of 56 pairs of ways up in the order of the slicer.
- Why the seam in the groove cannot do much better: twelve other ways up were sliced without the peg hole, and they had 202 to 505 marks, against 226. The rim beside the tail, the grooves of the plates or the rim at the legs rest on support, whichever way it lies.
- Thin edges stay where either seam runs out at the neck: skin with less than 0.4 mm behind it, shell 34 mm² with the groove and 18 mm² with the rim, body 147 and 119 mm². The check before printing does not name them.
- The turtle's shell with either seam, and the second figure's body, underside and tail tip, have no flat side on the plate and rest on support alone.
- PASS - `packages/mesh`, `packages/defaults`, `apps/web/src/split`, `src/ai` and `src/state`: 1076 tests, 4 skipped as before. New: `clearRim.test.ts`, `worker.shell.test.ts` (which also pins a kept split with its line in the groove, and that a small win does not turn a part), `layWords.test.ts`, and cases in `wayUp.test.ts`, `model.test.ts` and `dots.test.ts`.
- PASS - replay: the turtle split with the seam in the groove, and its plan from before made again, give the same points and triangles in all 11 parts as before the change (one hash over all).
- PASS - Chrome: all 57 tests of `model-split` and `clean-split` after merging main; after the last change of the rule the 9 about the seam, pegs, the way up and the assistant again.
- PASS - the real turtle split in Chrome with the seam in the groove, on the final code: 11 parts, the check before printing finds nothing, with and without pegs. The turtle with the seam on the rim and the second figure (11 and 13 parts) ran in Chrome before the last change of the rule; without the browser, every part of them lies the same way after it.
- PASS - typecheck; lint with 0 errors.
- NOT TESTED - a printed part; other printers, nozzles or support settings.

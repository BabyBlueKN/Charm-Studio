## Changelog

### 2026-12-29 The seam of a shell stays in its groove beside the neck

- 3D Splitter, Split it for me: the line round a shell comes from the colors, and those run over the groove by up to a triangle. Beside a neck the line climbed up to 2 mm up the back of the head, and the cut left it there and came out on the rim. A stretch of the line that hangs in front of its groove like this is now brought back into it, as the shape alone tells the groove (`rimInGroove`, packages/mesh). Where something bridges the groove, and across the place that a leg or an arm covers, the line goes on in the bend of the groove from the one sure place to the next; it went straight across before. All else of the line stays as it was. The same holds for a limb that lies in a groove, such as a curled tail.
- A cut through a groove whose seam still lies more than 0.5 mm from its line over 3 mm or more is tried again along the other lines that the plan now keeps for it (`edge.others`: fewer places moved, and the line as it was), and the one that strays least is kept. The same when a line cannot be cut. Only what still strays is told. A line that was drawn or dragged stays where it was put.
- The check after a cut counts all of the skin between the line and the seam. It counted only a part of it, and on one side of a neck nothing. Several places of one part on the same other part are told once, together, at the largest.
- Splits saved before open exactly as they were: they keep their own line, and the cut along a line is not changed.
- The tilted way to print a dome with its own support (`shellWay.ts`): when the best way round cannot be held, up to three more that are nearly as good are tried (`shellWayDefaults.tries`). A part whose best way holds keeps exactly the support it had.
- New numbers with their reasons: `edgeCut.hang` and `edgeCut.strayed` in packages/defaults. No size of the cookie standard changes.

## Test results

### 2026-12-29 The seam of a shell beside the neck

- On the figure made for `own-support.spec.ts` (a body, a head, a shell with a round bead), measured apart from the check: the seam lay up to 2.51 mm from its line and lies up to 1.11 mm now; the length more than 0.4 mm off went from 31.6 to 5.6 mm; skin of the bead left on the body from 13.4 to 1.6 mm². The check told two faults of the cut there and tells none now.
- The cut is touchy: lines that differ by a few tenths of a mm beside the neck gave seams between 1.1 and 9 mm off. So the plan keeps other lines to try.
- STILL OPEN, `own-support.spec.ts:74` is red, light and dark, at line 121: the check before printing tells "The wall here is about 0.23 mm thick" of the shell, about 7 mm² of its pointed rim behind the neck. It is not told of the part as cut, only with the hidden room taken off it. The test was not loosened.
- The tilted way of that shell was lost with the new cut: a wall of its support gave 0.65 mm at 17.6 mm height, the limit is 0.6. With the next way round it is back: 7.1 g, nothing left for the slicer (8.7 g with the old cut).
- `worker.shell.test.ts` 7 of 7: it also cuts along the line as it was before and gets the same parts, by a number made of every point. `rimInGroove.test.ts` (a dome against a block), `cutCheck.test.ts`, `model.test.ts`: 68 of 68. Typecheck clean.
- NOT TESTED: no print, no slicing; the plans of other real figures were not compared before and after with this version. Independent review pending.

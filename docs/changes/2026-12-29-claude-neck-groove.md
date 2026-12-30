## Changelog

### 2026-12-29 The seam of a shell stays in its groove beside the neck

- 3D Splitter, Split it for me: the line round a shell comes from the colors, and those run over the groove by up to a triangle. Beside a neck the line climbed up to 2 mm up the back of the head, and the cut left it there and came out on the rim. A stretch of the line that hangs in front of its groove like this is now brought back into it, as the shape alone tells the groove (`rimInGroove`, packages/mesh). Where something bridges the groove, the line goes on in its bend from the one sure place to the next. All else of the line stays as it was, to the last digit. The same holds for a limb that lies in a groove, such as a curled tail.
- A cut through a groove whose seam still lies more than 0.5 mm from its line over 3 mm or more is tried once more with the line brought back, and kept when it lies better. Only what still strays is told. A line that was drawn or dragged stays where it was put.
- The check after a cut counts all of the skin between the line and the seam. It counted only a part of it, and on one side of a neck nothing. Several places of one part on the same other part are told once, together, at the largest.
- Splits saved before open exactly as they were: they keep their own line, and the cut along a line is not changed.
- New numbers with their reasons: `edgeCut.hang` and `edgeCut.strayed` in packages/defaults. No size of the cookie standard changes.

## Test results

### 2026-12-29 The seam of a shell beside the neck

- On the figure made for `own-support.spec.ts` (a body, a head, a shell with a round bead), measured apart from the check: the seam lay up to 2.51 mm from its line and lies up to 1.37 mm now; the length more than 0.4 mm off went from 31.6 to 10.2 mm; skin of the bead left on the body from 13.4 to 1.6 mm². The check told two faults there and tells none now, so the browser test no longer leaves out what the check says of the cut.
- `rimInGroove.test.ts` (a dome against a block), `cutCheck.test.ts`, `model.test.ts`, `worker.shell.test.ts`: the last also cuts along the line as it was before and gets the same parts, by a number made of every point.
- NOT TESTED: no print, no slicing. Independent review pending.

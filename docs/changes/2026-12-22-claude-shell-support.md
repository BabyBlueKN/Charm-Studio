## Changelog

### 2026-12-22 - Support keeps off the surface that shows (CX-42)

- **The seam of a shell goes to the line where its rim is widest.** A rim that is a round bead curls under between the groove where it meets the body and its widest line, and rests on support there whichever way the shell lies. As with the two halves of a mould, Split it for me now cuts along the widest line: the strip that curls under stays on the body, where it looks up, and the shell lies on its opening with its back up. Support then only touches the inside, which is hidden once the parts are glued.
- It is a rule for any figure and does nothing where little is won: only when at least 100 mm² and half of the marks go compared with the best way the shell could lie with its seam in the groove, when the seam moves 12 mm at most, and when a quarter of the shell's surface at most changes sides. A lid that lies well on its flat back, a hat with a wide underside and two round halves keep their seam.
- When the cut cannot be made along that line, it is made in the groove as before, and flat after that. A message says so.
- **Each part lies so that support leaves fewest marks where they show, then with little support.** Until now the best way up counted support inside a joint like support on a face. Taller parts and parts that stand on support alone count as worse, so a heavy body stands on its own feet unless that costs much.
- **The plan and the list under "On the plate" say what support touches**: how much of the surface that shows, and how much that is hidden when the parts are together. The assistant gets both numbers too.
- Splits saved before are cut exactly as before: a saved cut has its own line, and how a cut is made along a line is unchanged, so it needs no new cleanup number. Their parts can lie another way on the plate, since that is worked out from the shape each time.
- New: `packages/mesh/src/clearRim.ts`; sizes in `splitterDefaults.edgeCut.clear` and `splitterDefaults.layWay`. NOT TESTED in print.
- Price: the seam now runs along the plain rim instead of in the groove, so it is easier to see there; the body gets a strip in the colour of the rim; and a shell printed in one colour takes longer, as its hollow is filled with support.

## Test results

### 2026-12-22 - CX-42, Windows, Node, Chrome and Bambu Studio

Measured on two real models, 150 mm high (private, not in the repository). "Marks" is surface that shows and rests on support. Estimate: the app's, surfaces over 50° from upright. Sliced: Bambu Studio on the command line, A1, 0.4 mm nozzle, 0.20 mm Standard, PLA Basic, automatic tree support, one colour; where support ends just below a surface was read from the G-code.

| Part | Marks, estimate | Marks, sliced | Hidden, sliced | Weight (support) | Time |
| --- | --- | --- | --- | --- | --- |
| Turtle, shell, before | 861 mm² | 225 mm² | 24 mm² | 70.0 g (0.3 g) | 2 h 29 min |
| Turtle, shell, now | 19 mm² | 13 mm² | 2038 mm² | 77.3 g (2.6 g) | 3 h 30 min |
| Turtle, body, before | 83 mm² | 48 mm² | 16 mm² | 64.8 g (0.1 g) | 1 h 59 min |
| Turtle, body, now | 80 mm² | 0 mm² | 0 mm² | 73.5 g (0.1 g) | 2 h 17 min |
| Turtle, head, before | 846 mm² | 426 mm² | 14 mm² | 48.8 g (0.3 g) | 1 h 37 min |
| Turtle, head, now | 65 mm² | 28 mm² | 88 mm² | 48.1 g (0.1 g) | 1 h 31 min |
| Second figure, body, before | 3408 mm² | 160 mm² | 0 mm² | 111.1 g (2.0 g) | 4 h 29 min |
| Second figure, body, now | 1776 mm² | 84 mm² | 208 mm² | 118.8 g (2.4 g) | 4 h 47 min |
| Second figure, underside, before | 395 mm² | 29 mm² | 5 mm² | 7.9 g (0.2 g) | 38 min |
| Second figure, underside, now | 13 mm² | 9 mm² | 21 mm² | 9.6 g (0.6 g) | 47 min |

- All other parts of both figures lie as before and are the same.
- In their own colours the turtle's shell and body together go from about 372 g and 30 h 30 min to about 330 g and 24 h 20 min, with what is flushed: lying on its opening the shell needs 171 changes of filament instead of 575; the body needs 550 instead of 459, for the strip of the rim (sliced for an A1 as well, colours grouped by a script, so approximate).
- Where the turtle's shell was touched (estimate, seam in the groove): lying as before, the rim beside the tail and legs, about 420 of 700 mm², and the grooves of the plates; on its opening, the underside of the rim nearly all the way round. No way up of 700 tried had less than 665 mm².
- Other seams tried on the turtle: between the white rim and the brown back, 0 mm² on the shell but 621 mm² on the body (sliced); the rim as a part of its own, 929 mm² (estimate) and one part more; the seam left in the groove and the shell on its opening, 130 mm² (sliced).
- The estimate is not the slicer: it counts more marks, and on the second figure's body it put a tilted way (607 mm² sliced) before standing (84 mm² sliced) until standing on support alone counted three times as much.
- PASS - `clearRim.test.ts` (new): a waved shell with a bead, cut along the new line, lies on its opening with under 40 mm² of marks; two round halves, a lid with a flat back and a hat keep their seam.
- PASS - `worker.shell.test.ts` (new): the same through the worker's own plan, cut and way up, on a made-up figure. `layWords.test.ts` (new), `wayUp.test.ts`, `model.test.ts` and `dots.test.ts` (new cases): the words, the order widest line, groove, flat, and a line the user changed.
- Thin edges stay where the seam runs out at the neck: skin of the shell with less than 0.4 mm behind it 34 mm² before, 18 mm² now, a lip on both sides of the neck; of the body 147 and 119 mm². Under 0.8 mm the shell has 52 and 29 mm², the body 209 and 224 mm². The check before printing does not name them.
- PASS - replay: the turtle's plan from before, cut with the new code, gives the same points and triangles in all 11 parts (one hash over all). The second figure's new split has the same hash as before.
- PASS - replay in the repository: `worker.shell.test.ts` pins the line in the groove and both parts of a rim cut along it; the same test, run on the sources from before, passes with the same numbers, and the two tests of the new seam and way up fail there.
- PASS - both real models split in Chrome: 11 and 13 parts, the check before printing finds nothing, with and without pegs.
- PASS, some only when run again - `packages/mesh`, `apps/web/src/split`, `src/state` and `src/ai`: 976 of 982, 4 skipped, 2 of `seat.test.ts` over their time limits (2.6 s of 2 s, and 180 s) on a computer at full load with other test runs; both pass when run by name. Browser `model-split` and `clean-split`: 55 of 56, one over its limit of 150 s; it passes alone in 1.5 min.
- PASS - typecheck; lint with 0 errors.
- NOT TESTED - a printed part; the shell in the slicer with other printers, nozzles or support settings.

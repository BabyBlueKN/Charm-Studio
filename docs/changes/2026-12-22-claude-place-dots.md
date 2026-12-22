## Changelog

### 2026-12-22 - Split it for me: change where a part comes off, with dots (CX-45b)

- **The line of a planned cut can be changed before anything is cut.** The pencil beside an arm, a leg, a head, a tail or a shell puts dots on its line: a few where it runs evenly, more where it bends. They are changed like dots drawn by hand (drag, add, take away, undo). **Use this line** puts it into the plan, **Back to the plan** leaves the cut as it was. The view turns when the line is on the far side.
- A cut that was flat stays flat while the changed line lies flat; otherwise it follows the line, with a flat face behind it for one peg. A cut along an edge keeps following the line, with its groove and the root of a tail. If it does not come free there it is cut flat instead, and the message afterwards says so.
- A line that is opened and not changed leaves the planned cut exactly as it was worked out. Changed lines are kept as cuts the app already had (`loop` and flat cuts), so nothing changes in how saved splits are read or made again.
- Dots are placed by `placeDots` in `packages/mesh` (`splitterDefaults.placeDots`: 6 to begin with, 28 at most, within 0.6 mm where that can be reached).
- Known: areas of colour, such as eyes, are still changed by clicks and have no dots (CX-43). Once one dot is moved the whole line is drawn through the dots, so elsewhere it can lie up to about a millimetre from where it was planned.

## Test results

### 2026-12-22 - CX-45b, Windows, Node and Chrome

- PASS - types and lint.
- PASS - `placeDots.test.ts` (new), `dots.test.ts` (three new: plan waits and is left alone, flat stays flat, edge keeps its groove and root), `worker.plan.test.ts` (new: on a made-up figure every planned limb and the shell get 28 dots at most, within 1 mm of the line on the skin, and an arm comes off along them).
- PASS - Chrome: `model-split.spec.ts`, the CX-45b test (opened and left, a dot taken away, undone and made again, kept, opened again, cut; the tail's dots can be seen and clicked) and the two Draw dots tests.
- NOT RUN: slicing and printing a part cut along a changed line.

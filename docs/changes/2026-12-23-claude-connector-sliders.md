## Changelog

### 2026-12-23 - Sliders for every connector, seen through the model, and connectors at a slant (CX-57)

- **Choose a connector and its sliders are there at once,** the same for all, each with a reset. A peg: width, length, gap, turn. Round pins: one or two, thickness, length, gap, distance apart. A taper: as before. For all three the place on the cut, dragged on the model or by two sliders, with Back to the middle. After a cut and in the plan of Split it for me.
- **It is shown while the sliders move,** before anything is made. What does not fit stops at the most that fits and says so in a sentence.
- **The chosen joint is seen through the model.** Its parts fade and the others fade more; the connector stands out in cyan, its hole in yellow and the cut face in light green, from every side, together and apart, also for magnets, loose pegs and a cut's own taper. Leaving the joint, another tool or the plate brings the solid model back. See inside stays the switch for all connectors at once.
- **A connector can be angled.** Tilt (up to 45°) and Tilt toward, as sliders and as a handle at the connector's end in the view; both stay lightly at 0 and at every 15°. The hole follows with the same gap all round, nothing is left open at the foot, and two pins lean alike. Where a wall would get too thin or the parts would no longer go together it leans less, and says so. The parts moved apart and the assembly sheet show the slanted way in, and it says when the slant costs support.
- The test piece for the fit has the thickness of the chosen peg or pin, and gaps around the chosen one. The checks before printing use the chosen gap, size and slant.
- What holds a part while it prints (its own support, its brace, its props) and the way it lies belong to the part with its connectors as they are now: a pin that is changed, moved or angled has them worked out again before anything is shown or saved.
- The place of a connector reads to a tenth of a millimetre, and 0 in the middle.
- Whoever touches nothing gets the same parts as before, and kept splits open as they were. Every choice is kept with the split and undone in one step.

## Test results

### 2026-12-23 · CX-57 sliders and slant (worker session, branch `claude/connector-sliders`)

- New tests on plain blocks: gap, turn, one or two, distance apart and place (peg and hole fit with the chosen gap, never through a wall, closed solids); the slant at 0, 20 and 45° for each kind: the same gap all round across the connector's own axis, closed, nothing left open at the foot, free along the connector; two pins parallel; less slant at a thin wall; none in a recess that only lets the part straight in.
- Browser tests at 1024 x 640: the preview moves before the slider is let go, reset, undo, keyboard, axe, wider letters, dragging the connector and its handle, faded when chosen and solid when left; the first two in both themes.
- Two real figures in Chrome, before and after this change, nothing touched: all 9 and all 11 saved parts are equal by checksum and size, measured again with the final code.
- Then changed (the peg at the end of the tail; the pins of the shell thinner, nearer together, with more gap and moved) and leaned (tail peg 9° along the tail, pins 8°): the checks before printing find nothing in either.
- On the larger figure (393 778 triangles) with a busy computer: the preview followed a slider in 148 to 268 ms; turning the view ran at 60 pictures a second both faded and solid. After a click on a joint the connector showed in 0.3 s and its cut face once after 11 s, while the computer was at full load.
- Not tested: a real print of any of this, slanted ones above all, and the support they need in a slicer.
- Found by the older browser tests and mended: the first size of round pins on a cut in two pieces (a ring) took half a minute and held up everything else; now 0.03 s, with one pin in each piece.
- Whole suites of the mesh, defaults and render packages and the splitter, on a computer at full load: 950 passed, 8 failed. Two of the 8 are private local files outside the repository. Of the other six, all time limits, four passed when run again; two still ran over theirs: `hollow.test.ts` (a large part, 120 s) and `rough.test.ts` (400,000 triangles, 4.4 s instead of 3 s). Neither those files nor what they test is changed here; CI has to confirm them.
- Splitter browser tests: 66 of 68 passed in the whole run; the two others (one joint by hand, both themes) pass after the mending above. In them the width typed as too wide is now 20 mm instead of 40, because the field ends where its slider ends.
- After merging main (37f70bb9) and the brace of the shell (97dd3438): both real figures untouched against main itself. 9 of 9 parts equal; of the other, 10 of 11, and its shell differs only because the brace is now chosen for it: set to tilted, 11 of 11 are equal. With the tail peg and the shell's pins at a slant the checks find nothing in either.
- New tests on a dome with two pins, both tilted on its own support and standing with its brace: when the pins are slanted, the old support is gone at once, saving waits for the new one, no pin runs through it, and undo brings back the one for the upright pins. The way a part lies counts its connectors, slanted ones too.
- Unit tests of the splitter, defaults, render and the touched mesh parts: 369 passed, 3 skipped. Splitter browser tests: 75 passed.

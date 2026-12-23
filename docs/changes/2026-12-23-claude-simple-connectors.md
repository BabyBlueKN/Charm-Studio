## Changelog

### 2026-12-23 — CX-57: one simple choice of connector

- **Three pictures and None**, the same in the plan, for one joint, for all joints and when a part is cut by hand: **Peg** (square, part of one piece, with a hole in the other), **Round pin** (part of one piece, with a hole in the other; two of them where there is room, so that the parts cannot turn), **Taper** (the shape of the cut itself, smaller and narrower toward its end, slides in). What the Splitter picks is shown as that connector, not as "Automatic".
- **A taper has four sliders at once:** height, taper, size and gap, each with its number to type and a reset. The cut face and the taper are shown through the model and follow the sliders, in the plan before anything is cut and for a joint that is cut already.
- **A shell gets two round pins**, far apart, with their holes in the body, so that it pushes straight on and cannot turn. The seam is cut as before.
- **A peg is no loose piece any more** but part of one of the two parts, so there is nothing to print and glue by itself. It goes on the part where it prints best: a face that looks up on the plate, then one that looks to the side (there it stands on an edge, so that its undersides slope), never a face its part lies on. Where neither part can carry one it stays a loose piece, and the app says so; beside a magnet too. "The peg is on" is under More options.
- **Pegs are plain and square**, no wider than a third of the joint. The wide bodies with many sides are gone. A hole ends in a point, so that it needs no support inside. A small face, such as the end of a thin tail, now gets one too.
- See inside shows pegs, pins and tapers through the parts they belong to.
- Everything else is under one closed "More options": sizes, room, which part has the pin, where the seam of a shell lies, and magnets. The hexagon, round and D-shaped loose pegs, and the words plug, seat and rectangles, are no longer offered.
- Changing a connector can be undone, is kept with the model, and is known to the assembly sheet, the check before printing and the assistant (`pin` and `taper`; the older names still work). Splits kept before open as they were made (peg layout 5 is for new ones).
- No fit has been tested in print.

## Test results

### 2026-12-23 · CX-57 simple connectors (worker session, branch `claude/simple-connectors`)

- Typecheck and lint of the changed files: clean. Unit tests of the changed code (pegs, built-in connectors, magnets, defaults, the splitter's own tests, the assistant): passed.
- Chrome, on the development server: `clean-split`, `magnets`, `model-split` and `parts-check`, 65 tests. 56 passed in the full run. The other 9 still expected the older pegs or words; they were corrected and passed when run by themselves. The full run was not repeated after that.
- Two real figures in Chrome, with 11 and 13 parts: planned, cut, one connector changed and undone, checked before printing (nothing found), saved, and opened again with the same result.
- Splits of both figures kept before this change open with the same shapes and the same loose pegs, byte for byte. In one of them three parts are turned another way for printing; the shapes are the same when they are not turned.
- Not tested: a print. The room round pegs, pins and tapers, and how strong a 3 mm peg is, are starting values. The production build was not tested.

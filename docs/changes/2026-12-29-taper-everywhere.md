## Changelog

### Cuts taper in from the seam and then are flat

- A part you click or draw around, and a straight cut through one place, now get a taper that begins right at the seam, goes in 2 mm and ends in one flat face. The parts center themselves, lie flat on the plate and need no peg. Depth, taper and gap can be changed, and it can sit on the part or on the body. Peg, round pin and none are still one click away.
- Under Connectors, "Taper" for all joints makes every cut of the split again that way, in one step to undo. A joint with no room for it keeps what it had, and it says how many did. Pins, pegs and holes for loose pegs come off the joints that are flat behind their taper; magnets stay.
- On such a flat face you can add 1, 2 or 3 holes for loose pegs.
- Splits that were kept before open exactly as they were.

## Test results

### TAPER-EVERYWHERE-1, 2026-12-29

- `edgeTaper.test.ts` on made-up rods and a ball: the two parts touch at the seam (under 0.1 mm), the flat faces are 0.1 mm apart and the taper 0.2 mm, more than 60 % of a 20 mm rod is flat, on the part and on the body. Less deep on a thin end, refused on a 1.6 mm rod.
- `taperAll.test.ts`, a made-up body with a head and an arm cut straight: both joints made again under the same names, without pins, undone and redone, kept and opened again with the same volumes. Pins for all or holes at one joint afterwards come off with the same press, in one step to undo.
- `cutTool.test.ts` and `cut-tools.spec.ts` with the new first choice, among them a straight cut with pins that gets the taper with one press.
- Not printed: how tight it fits is not known.

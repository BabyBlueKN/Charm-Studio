## Changelog

### 2026-12-22 CX-47, first step: pockets for magnets between two parts (engine only)

- **3D Splitter, not in the app yet:** the engine can make round pockets with straight walls in two parts, on one line, for bought magnets, so that the parts hold and come apart again (`packages/mesh/src/magnets.ts`, sizes in `magnetDefaults`). Common sizes from 3 × 1 to 10 × 3 mm, or a typed one.
- The pocket is never made smaller to fit. Where a magnet does not fit, the joint says why (no flat face, face too small, wall too thin beside or behind, another hole in the way) and names the largest common size that does.
- Against turning: two magnets, else one with a peg beside it, else one alone, and then it says that the parts can turn. The two pairs are marked opposite ways round, so parts turned by half push each other off.
- Magnets sit 0.2 mm below the cut face, so that one a little too thick does not hold the seam open.
- Data for the assembly sheet: how many magnets of which size, which way round each goes and how to check it, a warning about swallowing after the US Consumer Product Safety Commission, and an estimate of the hold.
- A test piece with five rooms round the magnet, 0 to 0.2 mm on each side, marked with dots.
- NOT TESTED in print: room, glue depth and wall are start values.

## Test results

### 2026-12-22 CX-47, first step: pockets for magnets between two parts (engine only)

- `packages/mesh/test/magnets.test.ts` (19 tests) with exact solids: pockets on one line, 5.2 mm wide and 2.3 mm deep for a magnet of 5 × 2 mm, with 1.2 mm of wall beside and behind; the parts with their magnets pull straight apart; a face 7.65 mm wide takes it and one of 7.55 mm does not, and names 4 × 2 mm; slanted cut, plug with slanted walls and room round it, ring in two halves, slightly and strongly curved faces; next to holes of pegs and pockets of other joints; the same pockets in either order of the parts.
- The estimate of the hold agrees within 5 % with what supermagnete.de gives for four discs of 5 mm, when those are taken as 0.1 mm from the iron plate. For contact it says a third to a half more than the seller does.
- Not tested: real figures, the app, slicing, printing, glue and the hold of real magnets.

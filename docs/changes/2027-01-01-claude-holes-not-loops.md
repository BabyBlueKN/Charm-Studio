## Changelog

### Fixed

- Print: a round hole that lies through a part is no longer said to hang over nothing and come out in loops, up to about 8 mm wide. Its top closes after a layer or two and is then laid across. So it is before saving and after slicing. Wider holes, a dome, a hem and a chin are named as before, also a chin over a narrow fold.

## Test results

### 2027-01-01, claude/holes-not-loops

- Sliced in Bambu Studio for the A1 with layers of 0.2 and 0.12 mm: holes of 3, 5, 8, 12, 20 and 30 mm in a block 10 mm deep and in a wall of 2 mm, two standing rings, a dome, a hem and a chin. Nothing was printed.
- Before saving: holes of 3, 5 and 8 mm are quiet in layers of 0.08 to 0.28 mm, turned in eight directions, 10 mm deep, and 20 mm deep in all but the thickest layers (before: named from 3 mm on). 12 mm and wider are named in a deep part, as is a standing ring with an opening of 15 mm. The 18 ledges of 1.2 to 2 mm stay named, no braid is.
- Two figures whose prints came out with loops stay named: 57 of 94 mm2, and 43 of 66, 55 of 74 and 68 of 75 mm2. In the sliced layers of the first 15 of 16 places stay, 58 of 74 mm2.
- New tests in `packages/bambu3mf/test/hangs.test.ts` and `apps/web/src/printing/lookFor.test.ts` cover both: the holes failed before, and a narrow fold that closes slowly failed with the first try of this mend, which asked only for the width.

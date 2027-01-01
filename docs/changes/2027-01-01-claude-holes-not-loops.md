## Changelog

### Fixed

- Print: a round hole that lies through a part is no longer said to hang over nothing and come out in loops, up to about 8 mm wide. Its top closes after a layer or two and is then laid across. So it is before saving and after slicing. Wider holes, a dome, a hem and a chin are named as before, also a chin over a narrow fold.

## Test results

### 2027-01-01, claude/holes-not-loops

- Sliced in Bambu Studio for the A1 with layers of 0.2 and 0.12 mm: holes of 3, 5, 8, 12, 20 and 30 mm in a block 10 mm deep and in a wall of 2 mm, two standing rings, a dome, a hem and a chin. Nothing was printed.
- Before saving: holes of 3, 5 and 8 mm are quiet in layers of 0.08 to 0.28 mm, turned in eight directions, 10 mm deep, and 20 mm deep in all but the thickest layers (before: named from 3 mm on). 12 mm and wider are named in a deep part, as is a standing ring with an opening of 15 mm. The 18 ledges of 1.2 to 2 mm stay named, no braid is.
- Two figures whose prints came out with loops stay named: chin 16 of 20 mm2, fringe 5.6 of 8.8 and ruffles 20 of 29 mm2, each with its ledge, asked by itself; face 45 of 66, hair 60 of 74 and shirt 68 of 75 mm2. In the sliced layers of the file that was printed: chin 5.2 of 5.9, fringe 4.2 of 4.9, ruffles 11.4 of 14.7 mm2.
- Sliced with support of ours beside them, three parts of a figure went quiet with the first try, as the support was taken for the other side of a hole: 21 mm2 became 0.2, 19 became 0.9 and 8 became 0. It no longer counts as a side: 6.1, 13.5 and 5.0 mm2 are told.
- New tests in `packages/bambu3mf/test/hangs.test.ts` and `apps/web/src/printing/lookFor.test.ts` cover both: the holes failed before, and a narrow fold that closes slowly failed with the first try of this mend, which asked only for the width.

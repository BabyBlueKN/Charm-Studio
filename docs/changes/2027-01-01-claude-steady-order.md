## Changelog

### Split it for me keeps left and right parts in order
- Similar parts form a pair only if each is closest to the other's mirror position. Ties stay in size order. The first member seen in size order sets the pair's turn. The left member goes first. Unpaired parts keep their slots.
- The limits for area and importance stay at 10%. Width, top, bottom and sideways distance from the mirror position must each differ by less than 3% of figure height. Each center must clear the midline by more than 3% of figure height plus a 0.1% margin.
- Part names keep their assigned numbers. New numbers skip those already taken. The saved format and reopening code are unchanged.

## Test results

### Split it for me keeps left and right parts in order
- Both new tests failed before the fixes. The four-part case gave 2, 1, 4 and the near-center case gave 3, 2.
- On a made-up figure 100 mm tall, the inner and outer pairs gave 4, 1, 2 at all three area changes (-0.003, 0 and +0.003 square millimeters). A one-way match and a tie also kept the unmatched parts in size order.
- With the opposite part at -4 mm, 200 shifts of 0.001 mm from 2.9 to 3.1 mm gave zero changes. With the opposite part at -14 mm, 200 shifts of 0.07 mm from 0 to 14 mm gave one change, from 3, 1 to 3, 2 at step 158 (11.06 mm). There was no reversal.
- All 56 tests passed in shapePlan, figure, simpleFigure and kept with two workers, including the 0.2% size changes on a made-up doll and reopening saved splits. Project typecheck passed. Lint passed on the changed TypeScript files. The full suite and independent review remain open.

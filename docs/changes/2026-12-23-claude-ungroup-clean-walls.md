## Changelog

### 2026-12-23 - Clean walls and round ends after Ungroup (W-68)

- **A wall looks whole after a piece is moved or deleted.** Before, a thread of the wall could go with the moved line, or a torn bump could stay where it had been attached.
- **The free ends of the pieces are evenly round.** Each end is now one smooth curve between the two corners where the line met its neighbour. Before, it was made of short stretches with small dents between them.
- A thin strip along a neighbour's wall now belongs to that neighbour.
- A stamp with no moved pieces stays as it was.
- No change to the file format.

## Test results

### 2026-12-23 - Clean walls and round ends after Ungroup (W-68)

- Made shapes, each in nine positions: a T, a stub in a corner, and a ring with a line taken off. All 27 cases and the goat drawing pass now, and all 28 fail with the code before this change.
- Two sample drawings at 65 mm, joined again: every point of the outline is the same, none added and none lost. Before, the second drawing lost three. The volume of the raised stamp in the app changes by less than 0.00001 % on both.
- Six other sizes: the walls differ by at most 0.006 % on the first drawing and 0.08 % on the second, as before. The tiny corners lost on the second drawing are not solved.
- Finding the lines takes about 1.4 times as long as before on the same busy computer: 0.57 to 0.70 seconds for the first drawing (0.37 to 0.55 before). The aim of 0.5 seconds is not met there. It runs in a worker.
- Still to be seen: a short edge at the foot where two free ends stand about 0.3 mm apart, or where the drawing itself has a very tight round corner. This comes from the rounded foot that all stamps share, so it was not changed here. A ragged notch that is in the traced picture itself also stays.
- Not tested: a print.

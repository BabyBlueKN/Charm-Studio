## Changelog

### 2026-12-31: Magnets: the true size of the hole, and a word when its wall is thin

- Under the sizes of a magnet, and on the assembly sheet, the hole is now told as it is made, across and deep: "Hole: 5.2 mm across, 2.3 mm deep." It comes from the numbers the holes are cut with. The "?" says why it can measure up to 0.2 mm less deep beside the hole, where the hidden face was set back.
- When less than 1.2 mm of wall is left round or behind a magnet in the finished part, for example in a hollow part with a thin wall, the panel of that joint says so in one line with the part and what helps, and the list of joints says it too. Before, only the check before printing told it. The number is `magnetDefaults.wallMm`, the one that check uses.
- Holes, parts and saved splits are the same as before.

## Test results

### 2026-12-31: Magnets: hole size and thin walls

- New tests: the hole that is told is the hole that is cut; the wall found near the pockets alone is the same as in the check before printing (0.9, 0.6 and 0 mm left); a part made hollow with a 0.8 mm wall is told, one with the usual 2 mm is not; the words; in the browser the line comes with a thin hollow wall and goes with a thicker one.
- Measured on a block: after the room behind the seam is taken, the bottom of the hole is still 2.3 mm from the seam, and 2.1 mm from the face beside it in the part that gave the room.
- Nothing was printed for this. Holes for magnets are still not print-tested.

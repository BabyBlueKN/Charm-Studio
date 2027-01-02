## Changelog

### Fixed
- Splitter: a leg whose foot comes off first is no longer cut lengthwise, with a third to a half of it left on the skirt. It was taken for the inside of an open mouth; such a pocket now has to be hollow (`OutSizes.hollow`, cleanup 39).
- Splitter: a flake or a thread with next to nothing in it is no part any more, however long it is (`nothingCrumb`, cleanup 39).
- Splitter: no needle of the body stands up through a part any more where an earlier cut left a sliver of skin, or a hollow inside the part. A spot with more than 0.1 mm2 of skin changes side only when at least nine tenths of that skin had been chosen by an earlier cut and were left behind; the tip of a shoe, a button or a claw that is still to come always stays. So does a sliver within 3.5 mm of the skin of its own side (`straySkin`, cleanup 39).
- Splitter: under the rim of a shirt, where an arm was, the line between two parts in the hidden face is made short. It left a spike of up to 5 mm before (`shortHidden`, cleanup 39).
- Splitter: the flat face of a joint lies one layer past the highest point of the seam, so that the part below it can stand on all of it. It lay a little short of it, and a ring stood on a few peaks of its seam (`pullStands`, cleanup 39).
- Splitter: a planned part that another one is cut out of along a flat plane keeps its name. It was called "Loose piece" and told as not planned.
- Splitter: a planned part that comes off in several pieces, such as a collar that the neck parts, gives each of them its name ("Collar", "Collar, piece 2") and says so. The second one was called "Loose piece".
- A split that was kept before is made again exactly as it was.
- The higher flat face that the part below stands on is tried only for the way out that is best without it, and kept only where it leaves no more skin on the wrong side.

## Test results

### Wrong cuts found on the test set
- 2027-01-01, claude/wrong-cuts-7957e5, standing on claude/train-58: the 38 made-up figures split on GitHub with train-58 and with this change on top. Right parts 166 to 170 of 244, parts nobody asked for 118 to 113, every part closed. The largest seam error in the main group 25.2 to 11.3 mm. One seam is worse: the hair of one figure, 4.8 to 11.1 mm.
- Parts with a needle of 3 mm or more: 11 to 4. Parts that stand on a flat side, where one is wanted: 114 to 123 of 159.
- Least support of each part in any way it can lie, all parts together: 80,811 to 76,603 mm3; parts with under 10 mm3: 271 to 293. Worse: the skirt of a sitting figure 65 to 323 mm3, the body under a hat 145 to 1,000 mm3, which stands on 1,046 mm2 now and on none before.
- The ring of a vase, a broken cone before, is whole. Turned over it stands on 1,687 mm2 with about 150 mm3 of support; the cone had about 100.
- 2,000 slivers on a sheet of 320,000 triangles are sorted in 0.13 s.
- New tests in `inlayWay`, `cutCrumbs`, `pull`, `straySkin`, `worker.pull` and `planCount`; those for the faults failed before.
- Not printed.
- `packages/mesh/test/straySkin.test.ts`: where the higher flat face is refused, the cut is the one without it. Counted from the start, the whole way out was lost with it: on a real neck 26 mm2 of skin stayed behind in place of 1.4.

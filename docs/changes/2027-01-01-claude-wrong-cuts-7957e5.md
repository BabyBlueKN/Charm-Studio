## Changelog

### Fixed
- Splitter: a leg whose foot comes off first is no longer cut lengthwise, with a third to a half of it left on the skirt. It was taken for the inside of an open mouth; such a pocket now has to be hollow (`OutSizes.hollow`, cleanup 39).
- Splitter: a flake or a thread with next to nothing in it is no part any more, however long it is (`nothingCrumb`, cleanup 39).
- Splitter: no needle of the body stands up through a part any more where an earlier cut left a sliver of skin, or a little skin on a large hidden face, or a hollow inside the part. A sliver within 4 mm of the skin of its own side stays as it was (`straySkin`, cleanup 39).
- Splitter: a planned part that another one is cut out of along a flat plane keeps its name. It was called "Loose piece" and told as not planned.
- Splitter: a planned part that comes off in several pieces, such as a collar that the neck parts, gives each of them its name ("Collar", "Collar, piece 2") and says so. The second one was called "Loose piece".
- A split that was kept before is made again exactly as it was.

## Test results

### Wrong cuts found on the test set
- 2027-01-01, claude/wrong-cuts-7957e5: the 38 made-up figures split on GitHub with main and with this change. Right parts 157 to 161 of 244, parts nobody asked for 122 to 117, no part lost, every part closed. The largest seam error in the main group 16.1 to 10.1 mm.
- Parts with a needle of 3 mm or more: 10 to 6. Estimated support of all parts together: 264,337 to 250,561 mm3. One figure needs more, a vase: 1,635 to 6,053 mm3, as its ring is a full disc now and no broken cone.
- Loose pegs and built-in connectors: 61 to 59. Three joints lie flat now and are glued, one got a peg.
- New tests in `inlayWay`, `cutCrumbs`, `pull`, `straySkin` and `planCount`; those for the faults failed before.
- Not printed.

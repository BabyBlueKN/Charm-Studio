## Changelog

### 2027-01-01: Joints of cuts by hand hold, and taper where they can

- **New tapers check the whole wall.** The check subtracts the finished part from the solid wall the joint needs. This catches narrow holes between the old measurement points. At least 1.2 mm of the other part stays behind the flat face of a joint that tapers in, but for its rim, measured before the cut is accepted. Where there is less, the joint is less deep or on the other side. Before, a cut could leave 0.06 mm, or come out through the skin, and was called fine. Nor is a joint seen from outside beside its seam where a limb slants: its wall leans in further there, or the other side or another connector is taken.
- **A square line gets its taper.** It was refused with "Draw a closed loop with more dots first".
- **Parts clicked at once, such as both arms, each get the taper they get alone**, in one step to undo. Together they came off nearly flat.
- **A thin top cut along the model's own edges is no longer refused** for a skin without thickness that the rounding of its points left there.

- **A cut on a large figure no longer ends "for want of memory"** where a taper is tried in several ways: what a try made is given back as soon as it fails.

- If a cut stops with an error, the engine frees the solids from that attempt. A ring too close to the bottom now explains that the part is too thin behind the line and suggests a shallower joint, the other side, or another connector.

New cuts record wall check version 2. Older cuts keep their original check, including any thin wall it missed. Not tested in print.

## Test results

### 2027-01-01: Cuts by hand, made-up figures

Each of these failed before the change: a wall of 1.2 mm behind a taper at six heights over the bottom of a rod, lines of 3, 4 and 5 corners on a box, two arms clicked at once against one arm alone, a top of 2 mm along the edges of the model, slanting limbs whose joint was seen from outside, thick and as thin as an ankle, and refused and good cuts that kept what they had made in the 3D engine. A step kept before, round a rod of 5 and of 3 corners, comes out the same to the last triangle. Computer sizes only.

The old check missed two bores 2 mm off center in a cylinder 80 mm across and 20 mm tall, cut halfway up. A bore 0.9 mm across reached the recess. A bore 0.06 mm across left only 0.9 mm of wall. The new check refuses the first cut and reduces the second taper to 1.5 mm. A saved step with the old check still opens at 2 mm.

On a 50,000-triangle cylinder (126 sides, each triangle divided into 100), the median time for a full cut was 6,420 ms before and 6,179 ms after, 3.8% faster. The runs alternated in pairs, with one warmup and seven timed cuts per version. This measures one synthetic shape on one machine.

The six new mesh cases failed before the fixes. An ordinary error in split left 135 of 136 tracked solids alive. It now leaves zero, with no duplicate deletions. Rings 0.5, 0.8 and 1 mm above the bottom now report too little material behind the line. The thin disc still falls back to no connector automatically and gives the reason when a taper is chosen by hand.

All 109 tests in edgeTaper, curveCut and recipe passed. Replaying both saved bore cuts matched the positions, indices and source tags from 69e6392ad across 19,896 triangles. TypeScript and lint on the changed files passed.

One test of the cut tool failed on 69e6392ad: an arm with a joint 3 mm deep was refused, as 3.7 to 5.1 mm2 of the joint lay open between 0.5 and 1 mm from its 52 mm line, and nothing further in. That nearer look is meant for shallow joints and now counts only for joints up to 2 mm deep. All 29 tests of the cut tool pass, with no limit changed.

## Changelog

### Flat cut faces and their seams in one plane (cleanup 37)

- Where a part comes off along a flat face, that face and the seam round it now lie in one plane as far as the seam allows. Before, one corner of the seam could be 0.15 to 0.35 mm lower than the face: the part stood on that corner, and the whole face was printed over nothing.
- Two causes, both in `flatten` of `packages/mesh/src/pull.ts`: the face was laid up to half a step of the plan's grid under the highest point of the seam, and it leaned by up to 2 degrees even when the seam was level. It now lies at the seam itself and is level to 0.2 degrees (`pullLevel` in the defaults).
- What is left of an uneven seam, up to 0.2 mm to both sides, goes into that plane. The seam moves by no more than 0.2 mm along the skin. Corners that are further off stay where they are.
- A seam that goes up and down by more than 1.5 mm, such as one over a shoulder, has no one plane to lie in. Its face is laid as before.
- Beside a flat face the seam follows its line more closely. The taper behind it began on the seam itself, and where the seam goes up or down the plan's grid held it up to half a step too far inside: the seam ran up to 0.6 mm off its line there. The taper now begins two steps of the grid inside (`SHELF`).
- Splits kept with cleanup 36 or before are cut as they were.

## Test results

### Level seams, 2027-01-01

- `packages/mesh/test/levelSeam.test.ts`: a ball with a cap whose seam is level, has a corner 0.3 mm higher or lower, or goes up and down by 0.15 mm. The part reached 0.2 to 1.1 mm past its flat face before, now at most 0.05; the rest 0.16 before, now 0.09 to 0.16, of which 0.1 is the room behind the seam all round.
- A seam that goes up and down by 3 mm is cut exactly as before. On a made-up doll with ragged colors the arms, whose seam does that, strayed 1.76 mm over 4 mm with a level face, 1.33 mm over 2.5 mm without.
- On the same ball with a corner of 1 mm the seam is at most 0.27 mm off its line, 0.2 of it on purpose; 0.6 before. On the level one it is 0.01 mm off, 0.17 before.
- NOT TESTED in print.

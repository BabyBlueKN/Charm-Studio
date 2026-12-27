## Changelog

### The seam you see closes first

Parts that were cut from one another had the same room everywhere, so a large curved joint could touch deep inside while its visible seam still stood open. New cuts of every kind (flat, along a line, round a limb, pulled off, tapered, band) now have a narrow band along the seam that is snug, and a little more room behind it: 0.2 mm on flat joints, up to 0.38 mm in large bowls. The room is taken from the hidden face of the part that stays. Skin that is seen does not change.

Joints under 6 mm across, pressed-in parts and thin walls stay as they were. Where no safe place for room is found, the joint stays snug all over and the message after the cut counts it. Peg tips of parts pulled straight off are bevelled. Splits and connectors saved before keep their numbers and come out as they did (cleanup 19 for new ones).

Behind "?" in the connector section one line and a small drawing say how the parts close.

"Check before printing" also tries where two parts touch first while they are pushed together, and names a joint that would touch inside before its seam closes.

All sizes are in `packages/defaults` (`splitter.jointRoom`) and are NOT TESTED in print.

## Test results

### Room behind the seam

New tests cover flat, bent, tapered, pulled and band cuts: gap at the rim and inside, which place touches first, volume, closed parts, unchanged skin away from the seam, whole pegs, the bevelled tip, joints under 6 mm, and splits kept with older numbers. The touching unit tests passed, file by file; so did typecheck and lint of the changed files.

On six local figures at print size, 105 joints were measured before and after. 44 got room, 47 were too small and 14 are pressed in, both as before. None failed. Every part that came off before still does, with no more overlap on the way. The closed seams look the same from outside. Along a seam that runs along the way in, the edge of the skin stands back by about 0.13 mm, more where that edge is feather-thin; one flake 0.3 mm thin on the underside of a hem was dropped.

A part that lies on its joint while it prints keeps that face flat, and the other part gives the room; two halves that both lie on it stay as they were. Tested on made-up parts and on one local figure: the first layer of that part stays 950 mm2, as split; with the room cut out of that part instead it would shrink to 304 mm2 (calculated, not sliced).

The room goes on evenly over flakes that a cut leaves on its face, thinner than a printer can lay down; before, they were taken for thin walls and the room stopped there with an edge. Beside a wall that really is thin the room begins gently. Both have a test.

The added processor time is 17 to 81 s for a figure whose cuts take 850 to 3,500 s, measured joint by joint on finished parts: 2 to 5 %.

NOT TESTED in print. Nothing here shows yet that a printed joint closes better.

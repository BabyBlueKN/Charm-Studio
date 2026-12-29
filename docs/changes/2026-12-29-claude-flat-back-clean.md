## Changelog

### The back of a flat cut is one flat face with a short, even taper (cleanup 26)

A part that comes straight off with a flat face (packages/mesh/src/pull.ts, `flatten`) now gets a cleaner one:

- The face may lean both ways, and up to 52 degrees instead of 35, whichever leaves most of the joint flat. Before it only followed the plane through the seam, so one high place, such as an ear, lifted all of it and left a wide slope on two sides. The taper rises 7 in 1 instead of 5 in 1.
- No dent any more where one line of the grid was read as empty, nor over a hollow of the rest under the joint, such as the socket of an eye.
- The taper starts from an even line through the seam and ends in an even edge, so that the steps of the seam run less far inward. The seam itself does not move, and the walls of 2 mm stay. Some ridges remain: the cutter (`object.ts`) follows the taper on a coarse grid, up to about 0.15 mm off in waves.
- Because the taper is narrower, a way straight off that had no flat face before can have one now, and is weighed as such when the way is chosen.

1, 2 or 3 loose pegs asked for on such a face were refused ("lock"), because parts that sit in a seat without a peg were taken for standing still. They now go with the part they sit in when it is checked whether everything comes apart, and the pegs go along the way the part comes off.

A split saved with cleanup 25 or earlier keeps its own numbers (`pullFlat24`) and its own order of pegs, and comes out as before. NOT TESTED in print.

## Test results

### Flat back of cleanup 26

New tests with made-up bodies: a ball with a wavy hairline, an ear and a thin neck (one plane, seam unmoved, walls measured); a grid with an empty line and the socket of an eye (no dent; the earlier numbers leave one of more than 1 mm); a seam with teeth (from half a millimetre in, the taper is the same within 0.05 mm as without them; the earlier numbers leave more than 0.15 mm); loose pegs beside parts in seats, and on a face that leans from the way off. After joining the repairs of group and ungroup and the new line tools: pull (46), pegs with kept joints and their worker (46), worker.pull (11), recipe with the kept cuts (105), recut and walkSafe (10) passed, and the build.

On real figures the sheets of the earlier numbers are the same to the last bit as before this change. Two real figures cut again after the join, with every setting of the app, came out the same to the last bit. Not sliced and not printed.

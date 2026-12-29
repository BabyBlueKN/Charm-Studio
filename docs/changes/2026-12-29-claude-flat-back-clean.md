## Changelog

### The back of a flat cut is one flat face with a short, even taper (cleanup 28)

A part that comes straight off with a flat face (packages/mesh/src/pull.ts, `flatten`) now gets a cleaner one:

- The face may lean both ways, and up to 52 degrees instead of 35, whichever leaves most of the joint flat. Before it only followed the plane through the seam, so one high place, such as an ear, lifted all of it and left a wide slope on two sides. The taper rises 7 in 1 instead of 5 in 1.
- No dent any more where one line of the grid was read as empty, nor over a hollow of the rest under the joint, such as the socket of an eye.
- The taper starts from an even line through the seam and ends in an even edge, so that the small steps of the seam no longer run on inward as ridges. The seam itself does not move, and the walls of 2 mm stay.
- Further in than two steps of its grid the cut follows the taper exactly (`object.ts`). Before it followed a picture of it on the coarse grid of the cutter, up to a tenth of a millimetre and more off in waves 2 to 3 mm long: most of the ridges that were seen came from there.
- Because the taper is narrower, a way straight off that had no flat face before can have one now, and is weighed as such when the way is chosen.

1, 2 or 3 loose pegs asked for on such a face were refused ("lock"), because parts that sit in a seat without a peg were taken for standing still. They now go with the part they sit in when it is checked whether everything comes apart, and the pegs go along the way the part comes off.

A split saved with cleanup 27 or earlier keeps its own numbers (`pullFlat24`) and its own order of pegs, and comes out as before. NOT TESTED in print.

## Test results

### Flat back of cleanup 28

New tests with made-up bodies: a ball with a wavy hairline, an ear and a thin neck (one plane, seam unmoved, walls measured); a grid with an empty line and the socket of an eye (no dent; the earlier numbers leave one of more than 1 mm); a seam with teeth (from half a millimetre in, the taper is the same within 0.05 mm as without them; the earlier numbers leave more than 0.15 mm); the cut taper of a ball lies within 0.02 mm (root mean square) of the one asked for, 0.056 mm before; loose pegs beside parts in seats, and on a face that leans from the way off. All of pull (44), pegs and recipe (76) and worker.pull (9) passed after merging main.

On real figures the sheets of the earlier numbers are the same to the last bit as before this change. Not sliced and not printed.

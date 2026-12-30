## Changelog

### A part that catches straight off takes the easiest way beside it, and is shown going that way

- Of the free ways within 15 degrees of that of the cut (`takenOff`, `asideWays` in packages/defaults) the one that rubs clearly less is taken, by more than 0.25 mm² (`lessMm2`, a sixth of what counts as catching); between ways about the same, the nearest. The limits of what catches are the same. Ways along which the joint opens as a loose peg needs it go first, by the same measure as in packages/mesh/src/pegs.ts, so loose pegs follow it.
- The part moves apart along that way on the screen, in the pictures and on the assembly sheet. Where its loose pegs had to go the way of the cut after all, it moves along the pegs on the screen; the steps of the sheet still show the way beside it there.
- The list says so in one sentence at the chosen part: "Pull Hair off a little to the side, the way it moves apart here."

Only for cuts from cleanup 26 with nothing built in; older splits stay as they are. NOT TESTED in print.

## Test results

### The easiest way off a flat back

Made-up bodies: a tail under a nub that is free at 9 degrees but still rubs over 0.67 mm² comes off at 12, where nothing rubs; one that hardly rubs at 6 degrees (0.13 mm²) stays with 6. The part moves apart along that way, and straight without one; the sentence is there only for a part that goes aside, and not where its peg leads it straight. partsCheck (35), clean and model (55) passed.

On a real figure the hair now comes off 9 degrees aside and rubs over 0.39 mm² at most, before 6 degrees and 1.12 mm² (the limit is 1.5), and goes on with one and with two loose pegs along that way. Two others go straight as before. Not sliced and not printed.

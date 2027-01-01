## Changelog

### Fixed
- Print, figures and models: a figure printed with Fast came out nearly hollow and could be crushed by hand. Every profile now gives at least 1.2 mm of wall (three walls with a 0.4 mm nozzle, six with 0.2 mm), 15 % filling that stands behind the whole wall, 5 solid layers and 1 mm on top and 3 below. Thin parts such as arms, legs and pegs get one wall more. Balanced and Fine had only two walls on most printers, so they get stronger too.
- The page shows the number of walls that a thin part really gets, and fewer can be chosen for it.
- Fast no longer chooses the filling that only holds up the tops. It can still be chosen by hand, and now says that it leaves a part nearly hollow.
- Cookie cutters and stamps are as they were.

## Test results

### The least strength of a figure
- 2027-01-01, claude/strong-figures: `strength.test.ts` goes through every profile of every printer and nozzle; `quick.test.ts` is brought up to date. `thinRow.test.ts`: the row of a thin part shows its own number of walls, and 3 by hand comes out as 3.
- Sliced, not printed.

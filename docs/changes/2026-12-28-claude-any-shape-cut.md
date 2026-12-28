## Changelog

### Click a part and Draw around it take off any shape
- One click on a tail finds all of it, also where it goes on under the edge of a shell. The color tells where it ends.
- Several clicked places that touch come off as one piece, such as a tail together with the belly.
- Where a cut cannot go straight in behind the line, the part is now cut along its whole edge instead of being refused. A switch says whether it gets a connector where one fits.
- A line drawn by hand beside a thin rim is understood too.
- A piece that would be too thin to print is refused as before.

## Test results

### Click a part and Draw around it take off any shape (2026-12-28)
- On a figure of 394,000 triangles with a tail that comes out from under a shell: one click finds the whole tail and cuts it off in 53 s with a peg, nothing left behind. A line of 44 dots drawn by hand from three sides, refused before, takes the same tail off in 35 s, with a peg. The bottom of the shell, refused before, comes off too, and together with the tail as one piece (four minutes while the computer was busy; no peg, as arms and legs hold it from all around).
- Cut straight off, the same two places had torn edges, as 4 to 5 % of their skin was in the way. What is chosen by hand now goes straight off only where at most 2 % is, and else along its edge.
- A joined piece that arms or legs reach in front of cannot be put back on around them: the help says to take those off first. Not tested in print.
- Types and lint clean. Tests of the cut tool, the kept steps, the pulls and the tail edge pass.

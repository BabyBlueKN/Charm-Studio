## Changelog

### Snap to edges: quicker, and on the edge itself

A line drawn with Snap to edges now lies on the middle of the groove or colour border, also between the points of the model, and follows it round sharp bends the straight way between two dots would cut across. What was worked out for a line is kept: one more dot, or one dot moved, costs only the stretch beside it. The finished loop gets a few more dots where that keeps it closer to the edge (0.2 mm instead of 0.35 mm). Cuts made before are made again as they were.

## Test results

### CURVE-SEAM-1, 2026-12-29

- Made-up sheets, dots 1 to 1.5 mm beside a slanted or waved edge: at least 95 % of the line within 0.2 mm of it and none 0.5 mm off, for a colour border and for a groove.
- One more dot, or a move of the pointer, looks at the edges of its own stretch only (counted in places looked at, not in seconds). A closed line drawn from what was kept is the same to the last digit.
- The skin a line is drawn on is built in a new way: on 500,000 triangles, some of them doubled, every number is the same as before.
- Processor time on a private model of 394,000 triangles at 100 mm, dots 10 mm apart: a dot 140 ms before and 31 ms after. Beside edges with no second one near, 83 % of the line lay within 0.2 mm before (five loops) and 100 % after (the two longest of them). Where two equal edges lie less than 2.5 mm apart the line still takes one of them by itself.

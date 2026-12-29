## Changelog

### 2026-12-29 Cookie cutters for difficult outlines

- Where two sides of a cookie lie so close together that the wall between them would be thinner than the cutting edge (0.5 mm), the cookie now stays in one piece there. Before, a curled up tail got a wall of about 0.2 mm over 30 mm. The part says so in plain words. Open space behind such a neck is then not cut out: that is said too, as a warning when it is large (100 mm² or more). This also holds for a saved design that is opened again.
- A slot narrower than 0.5 mm between two walls of a cutter is closed at that height, as the standard's least gap between blades asks for. Pointed ends of inside corners stay as they are: only slots and walls longer than 1.5 mm count. Cutters of older standards are not touched, also not in the cookie preview and when a thin cookie is made wider, and the sizes of today's standard are the same. Both rules are written down with the standard as proposals of the program, pending the owner's approval.
- A long slot that bends no longer ends in "The rim slope is too complex": where the slope needs more points than allowed, the last tries may lie farther beside it, 0.018 mm at most on the wall and on the lip (`cutterSlopeLimitMm`). An outline that settled before keeps the faces it had.
- Pictures: making thin lines thicker no longer leaves loose crumbs (a crescent 0.05 mm wide beside a dot of the jumpsuit at 50 mm). They were left over when a gap was filled that the drawing itself has in part.
- Stamps: one triangle folded back by a hair was turned over by itself and left the body open along its three edges. It now goes with the ones beside it.

## Test results

### 2026-12-29 Cookie cutters for difficult outlines

- 900 cutter plans (300 made-up outlines at 50, 65 and 80 mm): none refused, no wall under 0.5 mm and no slot under 0.5 mm longer than 1.5 mm. Before: 2 thin walls and 12 slots.
- 24 new tests of straight bays and curls from 0.1 to 12.7 mm between their sides: one closed shell each, no thin wall, no narrow slot, the gap to the stamp within 0.01 mm. A further 150 crowded curls and bays and 38 curls of two to three turns: none refused.
- The way from a picture to the set, with goat, jumpsuit and cow face at 50, 65 and 80 mm and made-up drawings: none refused, stamp and cutter closed, the stamp as large as asked for.
- The tests for the crumb and for the folded triangle fail with the code of before. The 26 rim tests pass, with the faces of the five known shapes unchanged; the line, foot, draft, same outline and narrow bay tests pass. Types and lint pass.
- One old test, gaps between two pieces, ran past its 120 s here on a full computer. In three parts it passes (131 s together), and the cutter outlines take as long as before.
- After the review: a cookie like the letter C (24 mm of open space, 0.1 to 0.45 mm in its neck) says that the space is not cut out, and at 0.55 mm it is cut out. A slope that would need more than 0.018 mm is refused (this test fails with the code of before, which went up to 0.054 mm on the lip). 84 crowded curls and bent slots with the new limit: none refused.
- Not run here: the whole test suite (GitHub runs it), a browser run, slicing, a print.

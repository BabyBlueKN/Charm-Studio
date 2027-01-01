## Changelog

### Fixed
- Print: with Fast, a part that carries our thin ribs or our lid on thin walls gets walls of one width again, as those supports are made for. Fast draws walls of changing width, and the ribs came out with a third less plastic. By color the other parts of that color get them too, so that it stays one object. Balanced, Fine, and the smooth block that comes by itself are as before.

## Test results

### Our thin ribs in Fast
- 2027-01-01, claude/ribs-in-fast: `slimWalls.test.ts`, two of its three tests fail without the change.
- A board of 30 x 24 mm over nothing, sliced with Bambu Studio for the A1. Plastic below the board with the thin ribs: 256 mm3, before 179, in Balanced 253; the plate takes 20 s more. With the lid on thin walls: 2,489 mm3, before 1,998, in Balanced 2,605, and no more time.
- Sliced, not printed.

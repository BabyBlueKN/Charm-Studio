## Changelog

### Changed
- Position for me keeps a part on its broad side when only small spots of it begin in the air, such as two cuffs under a shirt, and says so: "2 small pieces begin in the air, 54 mm² in all: a little rough there, but it stands well." Before, such a part was stood up on a narrow side.

### Fixed
- A slope made of little steps no longer counts as a piece that sticks out over nothing.
- STL and OBJ files that are added to a print together are judged for their size together: a mouth of 3 mm beside a head of 40 mm stays 3 mm high, and the list says where its size came from.

## Test results

### Position for me: small spots beside a broad side
- New tests on made-up shapes: a broad body with two cuffs that begin 0.9 mm below its sleeves stays as it lies; with cuffs 2.5 mm long it counts as before; on little, or with too much beginning in the air, it counts as before; a side without spots wins where it prints as well. Without the rule two of them fail.
- A slope of little steps beside a wall: without the mend it seemed to stick out 22.7 mm.
- 166 parts of seven figures, 315 looks, before and after: no part gets another side, one gets another word (one spot of 12 mm² under a wide dress). It took as long as before.
- The limits (1.5 mm, 60 mm², 15 % of what lies on the plate) are careful guesses. Not proven by a print.

### Files added together
- New tests: a small file beside a larger one in any order, two small ones apart as in their figure, a figure 1.5 units high in two files, one file alone (as before), one much too large, a flat one. The list scales the small file once and says so.
- When the sizes beside each other cannot be given, the list says so and still takes further files; without this nothing more could be added until the page was loaded again (the new test shows both).

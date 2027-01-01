## Changelog

### Fixed

- "Position for me" leaves a skirt on its wide flat hem. The scalloped edge of the skirt over it, a lip less than 1 mm wide, was measured along its length and taken for a shelf of 10 mm, so the body was laid upside down on its small cut waist. A lip that grows into the wall beside it within six layers is now measured to that wall. A shelf that ends short of a wall, or runs beside one that it never joins, still counts as a shelf.

## Test results

### A strip beside a wall, 2027-01-01

- New tests; the strips fail without this mend, the shelves failed on a first try of it that was taken out again (`packages/mesh/test/wayUp.test.ts`, `position.test.ts`): a strip that joins its wall soon above, and one whose edge leans in on its way there, are no shelves. A shelf 14 mm long stays one when it ends 0.3, 0.5, 1, 3 or 5 mm short of a wall, runs 0.3, 0.5 or 2 mm beside one, is thinner than two layers, or joins the wall only 3 mm up.
- The large parts of seven real figures: one body stands on its hem again, with 3,430 mm² in the first layer where 412 mm² lay upside down. No other part lies differently, and looking takes as long as before. Sliced in Bambu Studio: 1.0 h and 31 g on its hem without brim or support, 1.6 h and 35 g upside down. Nothing was printed.

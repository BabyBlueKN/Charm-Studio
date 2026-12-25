## Changelog

### A purge piece of use (W-65, slice 9)

- Parts printed one after another: under "Purge piece" one chooses what it is, "Plain block", "Small pot" or "Card stand", each with a small picture and about how much more time and filament it takes. The plain block stays the first choice, and its files are the same as before.
- The shape is as high as the changes of its part. Where that is too low, or the shape would take a further plate, the block stays, and one line says how many and why.
- The extra time and filament of a shape are estimated on their own terms: a long even strip has hardly any moves.
- Cookie parts, handles, locks and tested settings are as they were. Not tested in print.

## Test results

### W-65 slice 9, 2026-12-24 (branch `claude/useful-purge`)

- Sliced with Bambu Studio 02.09.02.65 (`tools/bambu/purge-check.ts --shape`), A1, 0.2 mm, nothing printed. Two real figures, plates with purge pieces, Normal: of 1397 changes 1394 go into the block, 1393 into the pot, 1394 into the card stand; 3 into support each; 1 into the part with the pot. 646, 664 and 662 g; 43.5, 44.2 and 45.3 h. Small: 5, 5 and 4 of 1401 into the part, with the block too; open.
- Two cones on the A1 and the X2D, Normal and Small: all 349 changes into the piece with every shape. No support at any piece.
- Not sliced: figure 2 on the X2D, whose small plate Bambu Studio refuses with the block as well. Layers other than 0.2 mm were not checked.
- What a shape takes more than the block, estimate against slicer: at most 13 minutes and 3 g off on the figures it was fitted to, 6 to 40 minutes and 1.4 g on the cones.
- Files with a plain block have the same contents as with the code before (A1 and X2D, Normal and Small).
- `packages/bambu3mf/test/pieceShape.test.ts` (23 tests), `apps/web/src/print/pieceShapes.test.ts`, and `apps/web/e2e/purge-shape.spec.ts` (3 tests: choice, cost, keyboard, plate, file, back to the block; axe, 768 to 1440 px, Verdana, letters 125 %, both themes). `print-orders`, `print-order`, `print-tab` and `print-post` pass (14 tests).

## Changelog

### Paint: give each area of a plain figure its own color; faulty edges in red (2026-12-31)

- **Give each area its own color**, in Paint. The eyes, mouth, arms and belly of a figure without colors are found by the grooves around them, and each area gets a filament that is easy to tell from the others. After that a click on an area changes all of it to the filament chosen. "Areas" gives more or fewer of them, "Smooth borders" makes their edges smoother. It is one step to undo, and the shape stays as it is. The areas are found the same way as the parts of Split it for me.
- A model that has colors, or was painted already, is asked about first. The colors of the file stay beneath.
- A file without colors now opens in Paint. Before, Paint only said that it had none.
- **Faulty edges**, at the top of Prepare: how many there are, "Show in red" draws them as red lines on the model, and "Mend them" does only the repair.

## Test results

### Colors by grooves and faulty edges (2026-12-31)

- A made-up figure with grooves 1 mm deep, one color (80.4 % of the skin right to begin with): two eyes, mouth, belly and two arms each found as an area, 99.5 % of the skin in the right one of 8 areas. With grooves 0.5 mm deep 99.0 %; the mouth is not found then.
- Two made-up dolls without their colors: 99.4 % of the skin right with 40 areas (45.8 % to begin with) and 99.2 % with 25 (58.8 %). With only 12 areas 93.0 % and 97.6 %: the large ones stay the longest, the eyes come later.
- On a private figure of 393,778 triangles only half of the mouth was found at first. A small area now takes the rest of itself from the larger one beside it, up to the groove; the two dolls stayed as they were.
- New tests: `grooveAreas.test.ts`, `worker.grooves.test.ts`, `grooveDesk.test.ts`, one more in `check.test.ts`, browser test `groove-colors.spec.ts`, and more steps in `one-editor.spec.ts` and `model-split.spec.ts`.
- Not tested: prints. Borders follow the triangles of the model, so on a coarse model they show small steps.

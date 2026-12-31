## Changelog

### 2026-12-31 3D Imagine: five places where one looked twice

- Print says at the save button why there are two files, for example "Left eye and Right eye print from a second file, with a 0.2 mm nozzle", with "Use one file" beside it. The choice further up is as before.
- In Edit a click on Box, Cylinder, Ball or Cone adds it at once, in the free place nearest the middle of the plate, and it is selected; its color dot shows the filament it is drawn in; Undo takes it away. Dragged into the view it goes where it is let go, also onto a surface. Before, a click only took it in hand. The Add panel works as before.
- Paint: once painted, the button's place says "Painted with these filaments", and nothing below it moves. "Done" says where it leads, for example "Back to Split".
- Split: "Natural parts" and "Every color its own part" show which one is chosen.
- Edit: a browser that remembers several sections as open, from before, shows only the first of them.
- Prepare: the six tools by hand have one "?" for all of them in place of one each, and still stand two in a row. The list of parts names the model that is still in one piece.

## Test results

### 2026-12-31 3D Imagine: five places where one looked twice

- `nearestFree.test.ts`: the middle when free, else the nearest free place, never inside another shape.
- `easy-edit.spec.ts`: a click adds a shape beside the last one, a dragged one lands where it is let go; Prepare's one mark tells of every tool; the chosen way to split is marked; the rows of Paint stay where they are after "Paint with these filaments". `print-where.spec.ts`: the note at the save button, and back to one file. `carry.spec.ts` takes its shape from the Add panel now.

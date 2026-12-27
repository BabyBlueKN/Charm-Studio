## Changelog

### 2026-12-26: Text on a model in the 3D Editor

- **Text on model** in the tools of the 3D Editor: click a place on a part and type. The letters follow the surface, raised or sunken, in the colour of the part or in a filament of their own. Drag the text to move it, use the two handles to size and turn it, click it later to change it. Deleting it gives back the part as it was.
- **A drawing** can take the place of the words: a shape of the library, or an SVG or picture of one's own.
- Works on the editor's own solids and on opened STL, 3MF, OBJ and GLB models; the colours of the model stay. Over small folds the letters follow an evened surface, so none of them sink in.
- Says in plain words when a place is too small or bent too sharply, when less than 0.8 mm would be left behind sunken text, or when letters would run into something; that text is not made. It warns about lines thinner than the nozzle prints, and about less than 0.8 mm left between two sunken letters or between a letter and an edge of the model. Nothing is thickened without asking.
- What was painted on an opened 3MF stays round the letters. Resizing keeps the way back to the solid the text was put on.
- Saved designs have a new schema number. Designs without such text are still written as before and open in older versions.

## Test results

### 2026-12-26: Text on a model in the 3D Editor

- Letters (packages/mesh/test/textOn.test.ts, 32): exact height on a flat side, a post and a ball, raised and sunken; letters with holes; closed results; colours kept; folds under a line of text; a text that would run into something else or leave too little behind it is refused; a drawing out of all proportion is refused before it is made; a model of a million triangles.
- What is kept (apps/web/src/text/onModel.test.ts, 16), edits that cross each other, undo, redo and opening while a text is being made (apps/web/src/state/modelText.test.ts, 10), and the colours painted round the letters (packages/io/test/trianglePaint.test.ts, 5, and apps/web/src/export/marksOnText.test.ts, 4). Where the pieces of a painted triangle lie was not checked on a real file.
- An independent review found 12 faults and all of them held. Eleven were reproduced with a failing test before the fix; the lost marks round a letter were confirmed by reading.
- The second review found three more, all of them held and are fixed: a floor that touches the back of a wall or comes out by a hair, a wall that is thinnest at the edge of a letter, and crossings of up to 0.05 mm that were let be. Walls are now measured exactly from triangle to triangle, and in tight pleats the letters are made as a solid that is joined or taken out. 600 random walls (0.5 to 3 mm, flat, tapered, bent; text at any angle, raised and sunken): 297 made, 303 refused with a reason, no hole, no wall under 0.8 mm among those made, nothing crosses. 60 of them run in the test.
- The random walls also showed that the edge of a finely meshed side was taken for a fold, and bent a text a few mm beside it. That is fixed.
- The third review found four more, all of them held and are fixed: thin walls between two sunken places of one text, a corner of a letter that points at an edge of the model, crossings as small as rounding that were let be, and previews of a closed text that were never stopped. Each has a test that failed before. A second random test puts two sunken places side by side, corners beside edges and another body close by, each measured apart from the program; all three kinds failed on the code before. It passed with 600 tries, and so did the 600 random walls again.
- 108 names on three private figures, raised and sunken: 95 made, all closed and with 0 new crossings, now counted without any allowance; 13 refused with a reason, on the tightest folds of two of them. 25 of the sunken ones warn of less than 0.8 mm between letters, at 10 mm height. The exact text took 2 to 6 s in the middle and 15.6 s at worst on a fully loaded PC, over the 10 s aimed for; letters made as a solid take longest.
- Browser, before the second review: 4 of text on a model passed, 6 of 7 of the 3D Editor. "2D and Split come with a stamp" failed: two undos left one stamp. On a slow PC the app can record making room as a step of its own (read in the code, not reproduced).
- Whole suites on a busy PC, before the second review: mesh 1,070 passed and 2 failed; document, kernel, render, defaults, io, bambu3mf and the app 2,058 passed, 11 skipped and 2 failed. Three ran into their time limit (unseen, cutter, worker.shell) and were not run again. The fourth was the preview's 0.2 s on the million-triangle ball: it now counts the time the processor worked, the middle of twelve, and all 23 passed. Lint and build passed.
- Preview on three private figures (up to 740,000 triangles) on a busy PC: 1.8 to 3.5 s by the clock in the middle, so the flat outline shows at once and the finished letters after.
- What the 0.2 s test measures: the processor time of the thread that makes the preview, the middle one of twelve previews on a ball of a million triangles, which must stay under 0.2 s. It was about 0.16 s. It does not measure the wait by the clock, which was 0.14 to 0.84 s on the busy PC, and single previews may take longer than the middle one.
- Nothing has been printed.

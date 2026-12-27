## Changelog

### 2026-12-26: Text on a model in the 3D Editor

- **Text on model** in the tools of the 3D Editor: click a place on a part and type. The letters follow the surface, raised or sunken, in the colour of the part or in a filament of their own. Drag the text to move it, use the two handles to size and turn it, click it later to change it. Deleting it gives back the part as it was.
- **A drawing** can take the place of the words: a shape of the library, or an SVG or picture of one's own.
- Works on the editor's own solids and on opened STL, 3MF, OBJ and GLB models; the colours of the model stay. Over small folds the letters follow an evened surface, so none of them sink in.
- Says in plain words when a place is too small or bent too sharply, when less than 0.8 mm would be left behind sunken text, or when letters would run into something; that text is not made. It warns about lines thinner than the nozzle prints. Nothing is thickened without asking.
- What was painted on an opened 3MF stays round the letters. Resizing keeps the way back to the solid the text was put on.
- Saved designs: schema 30. Designs without such text are still written as before and open in older versions.

## Test results

### 2026-12-26: Text on a model in the 3D Editor

- Letters (packages/mesh/test/textOn.test.ts, 23): exact height on a flat side, a post and a ball, raised and sunken; letters with holes; closed results; colours kept; folds under a line of text; a text that would run into something else or leave too little behind it is refused; a drawing out of all proportion is refused before it is made; a model of a million triangles.
- What is kept (apps/web/src/text/onModel.test.ts, 16), edits that cross each other, undo, redo and opening while a text is being made (apps/web/src/state/modelText.test.ts, 7), and the colours painted round the letters (packages/io/test/trianglePaint.test.ts, 5, and apps/web/src/export/marksOnText.test.ts, 4). Where the pieces of a painted triangle lie was not checked on a real file.
- An independent review found 12 faults and all of them held. Eleven were reproduced with a failing test before the fix; the lost marks round a letter were confirmed by reading.
- Sides of a letter may touch themselves or the skin at their own foot by up to 0.05 mm in a tight pleat. That is said as a warning. Anything else that crosses is refused.
- Browser: 4 of text on a model passed, 6 of 7 of the 3D Editor. "2D and Split come with a stamp" failed: two undos left one stamp. On a slow PC the app can record making room as a step of its own (read in the code, not reproduced).
- Whole suites on a busy PC: mesh 1,070 passed and 2 failed; document, kernel, render, defaults, io, bambu3mf and the app 2,058 passed, 11 skipped and 2 failed. Three ran into their time limit (unseen, cutter, worker.shell) and were not run again. The fourth was the preview's 0.2 s on the million-triangle ball: it now counts the time the processor worked, the middle of twelve, and all 23 passed. Lint and build passed.
- Preview on two private figures (up to 740,000 triangles) on a busy PC: 0.9 s in the middle, 5.4 s at worst, so the flat outline shows at once and the finished letters after. The exact text took 0.4 to 3.9 s. On a ball of a million triangles the preview takes about 0.17 s of work, and 0.2 to 0.7 s by the clock on the busy PC.
- Nothing has been printed.

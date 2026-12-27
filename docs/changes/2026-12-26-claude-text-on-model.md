## Changelog

### 2026-12-26: Text on a model in the 3D Editor

- **Text on model** in the tools of the 3D Editor: click a place on a part and type. The letters follow the surface, raised or sunken, in the colour of the part or in a filament of their own. Drag the text to move it, use the two handles to size and turn it, click it later to change it. Deleting it gives back the part as it was.
- **A drawing** can take the place of the words: a shape of the library, or an SVG or picture of one's own.
- Works on the editor's own solids and on opened STL, 3MF, OBJ and GLB models; the colours of the model stay. Over small folds the letters follow an evened surface, so none of them sink in.
- Says in plain words when a place is too small or bent too sharply, and warns about lines thinner than the nozzle prints. Nothing is thickened without asking.
- Saved designs: schema 30. Designs without such text are still written as before and open in older versions.

## Test results

### 2026-12-26: Text on a model in the 3D Editor

- New tests of the letters (packages/mesh/test/textOn.test.ts, 19): exact height on a flat side, a post and a ball, raised and sunken; letters with holes; closed results; colours kept; folds of 1, 1.5 and 2 mm under a line of text with no crossings and every letter whole; a pleat that turns under itself is said; a model of a million triangles.
- New tests of what is kept (apps/web/src/text/onModel.test.ts, 13): no trace after deleting, saved and opened, copied, resized, STL and 3MF, a full palette, one colour per text; three library drawings raised and sunken, closed and with the exact volume.
- Browser (apps/web/e2e/text-on-model.spec.ts, 3): raised, dragged, sunken, undone, deleted; sunken with a colour, saved, opened, changed by a click and from the list; a drawing from the library and from a file; axe in both themes.
- Unit tests of mesh, document, kernel, render, defaults and the app's export, text, ui and state folders: 2,122 passed, 7 skipped, 2 failed in that run. One was a new test read while its code was being changed, the other ran into its 60 s limit on the busy PC. Both passed when run again by themselves. Typecheck and build passed. After that run the line was levelled on pleats, a second try was added where there seemed to be no room, and drawings were added: the tests of text, of what is kept, typecheck and lint were run again, the whole suites and the build were not. The browser tests (3 of text, 7 of the 3D Editor) ran before the second try was added.
- On two private figures 150 mm tall (up to 740,000 triangles) in the app: raised and sunken names on the back of the skirt. The finished letters took 1 to 2 s on a busy PC. The wrapped preview took up to 2.5 s there, not the 0.2 s aimed for, so while a text is dragged its last shape goes along at once.
- Nothing has been printed.

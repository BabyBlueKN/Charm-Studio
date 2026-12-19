## Changelog

### 3D Splitter: open GLB, OBJ and STL models, cut them, and move the parts apart

- Open a model from a file or drop it on the page. It shows in its own colours and stays in this browser with its cuts. When a file has no usable size it starts at 150 mm tall and asks for the height.
- Cut straight through, in one of three directions or along a line drawn across the model. The places the cut goes through light up while it moves, and each can be left whole. Undo and redo, also after the model is opened again.
- A slider moves the parts apart and together again. Parts can be named, hidden and shown in a colour of their own.
- Save all parts as STL files in a ZIP, or one part alone. The files have the shape, not the colours.
- A model with faults is shown with what is wrong, and is not cut. When a cut has to move a little so that it leaves no thin film, the app says by how much.
- Not there yet: splitting off an object along its own edge, pegs, filling and hollowing, repair, and 3MF with colours. With several pictures or tinted materials the colours are only as fine as the points of the model.

## Test results

### 3D models in the Splitter (2026-12-16, Windows, Chrome)

- Unit and kernel tests: 1,169 passed, 5 skipped. New: reading the three file kinds (rigged, moved and unusual files too), the outlines of a cut against the exact engine, telling places with the same middle apart, colours after a cut, the library of models and its recipe.
- Six private figures of about 0.5 to 1.1 million triangles: shown after 1.0 to 1.6 s, checked for faults after 3.9 to 7.5 s, cut in 4.5 to 8.8 s, saved in 1.3 to 2.3 s. Before the review fixes, all 15 saved parts were checked with a second program: closed, and their volumes add up to the original within 5e-10.
- `model-split.spec.ts`: ten tests, with no WCAG A/AA violations in light at 1440 px and dark at 1024 px.
- All browser tests pass, 16 skipped as before. Three that type sizes in inches first failed on a development server that had been running since before a merge; they pass on a fresh one. The production build passes its 15 tests, which now include the Splitter.
- An independent review found four serious faults: the wrong one of two places with the same middle was cut, closing a model at the wrong moment stopped later cuts, and work could be lost in two ways. They and nearly all smaller findings are fixed, each serious one with a browser test. A second review of the fixes confirmed the four and found six more, the worst a changed size that kept old cuts; these are fixed and tested too.
- Not done: no part was opened in a slicer or printed.

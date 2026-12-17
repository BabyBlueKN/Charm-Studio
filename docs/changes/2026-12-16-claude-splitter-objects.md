## Changelog

### 3D Splitter: click an object and split it off along its own edge

- “Choose an object”, then click an arm, an eye or something held in the hands. The object that stands out by its colour and its crease lights up. “Smaller” and “Larger” change how much of it is taken; more clicks add objects, and a click on something chosen takes it away.
- “Split off” cuts along the edge of the object. The cut inside is curved and reaches the surface only at that edge. The result is checked like a straight cut, and nothing is changed when it does not pass.
- Without a mouse: turn the model with the arrow keys until the object is in the middle, and press Enter.
- Undo and redo, the Together–Apart slider, names, saving and straight cuts work on these parts as before. A model keeps these cuts in the browser and makes them again when it is opened.
- Not there yet: pegs between the parts, filling and hollowing, repair. Things of the same colour without a crease between them cannot be told apart by a click.

## Test results

### Objects split off by a click (2026-12-16, Windows, Chrome)

- Unit and kernel tests: 1,189 passed, 5 skipped. New: the cut around an object, hollow spaces and loose bodies beside it, the choice kept as text and read back on parts cut before, the edge on coarse models.
- `model-split.spec.ts`: 12 tests pass on a fresh development server and in the production build (17 tests there with the other two files). The two new ones click two objects, change and drop them, split them off, cut straight afterwards, and open the model again: the saved files are the same to the last byte. No WCAG A/AA violations in light at 1440 px and dark at 1024 px.
- Two private figures of 0.7 and 1.1 million triangles in the app: objects found in 3.0 and 4.6 s, a click answered in about 1 to 2 s, an object split off in 7 to 10 s, a head of hair in 15 to 32 s.
- Known: opening a model makes its cuts again, 58 s for five objects on the first figure. Edges through fine hair strands are still a little rough.
- Found by the new browser test and fixed before release: on a coarse model the edge could be moved so far that a small choice vanished.
- Not done: no part was opened in a slicer or printed.

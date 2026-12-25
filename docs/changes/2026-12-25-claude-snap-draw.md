## Changelog

### 2026-12-25 - Draw around it snaps to edges and tidies the line

- **3D Splitter, Draw around it and Draw dots: Snap to edges** takes the place of Follow grooves, on from the start. A few rough dots are enough: the line goes to the groove or the border of two colours beside it. The whole line is looked at together, so it keeps to one edge; before, each dot went to the deepest groove within 3 mm by itself, on a striped sleeve to the wrong side of the stripe, and on a skirt from one fold to the next.
- **When the loop closes it is made tidy:** a dot far out and back again and a small loop are taken out, the line is smoothed, and it gets dots of its own that lie on it. Undo, or Back, gives the dots back as they were drawn. With Snap to edges off, the line stays as it was drawn.
- The dots are shown on the line, not beside it. A dot moved on a closed line goes to an edge right beside it.
- Backspace takes the last dot away also right after a click on the switch.
- Cuts made before open as they were.

## Test results

### 2026-12-25 - Draw around it snaps to edges and tidies the line

- New: `packages/mesh/src/snapLine.test.ts` (10 tests, made-up sheets with folds and painted borders), four tests in `dots.test.ts`, one browser test in `cut-tools.spec.ts`.
- Unit tests: 3,709 of 3,723 passed, 13 skipped, 1 ran out of time on the busy computer (`cutter.test.ts`, not touched here) and passed by itself. Browser tests that draw (cut-tools, small-windows, lessons, model-split): all passed, one of them after it was told to turn Snap to edges off, as it checks single dots.
- Private figure of 829,518 triangles (not in the repository), in the app and in Node: rough loops of 6 to 12 dots round the face, an eye, an iris, a stripe and a collar lie on the edge meant; closing takes 0.1 to 0.8 s, and the first line 3 s more while the edges of the part are looked up.
- Known: where an edge lies further than 3 mm from the dots, the line stays where it was drawn. Not tested: a finger on a touch screen, and other figures. NOT printed.
- A second private figure, six sloppy loops of 4 to 10 dots: right round an eye and an eyebrow (its tips cut short); a mouth right but for its lower lip, where it took the inner edge; a face right beside the hair and across the forehead where the hairline lay further than 3 mm from the dots. **Wrong round an earring**, where dots beside it fell on the hair far behind: dots have to lie on the thing itself. A blush without an edge stays about as drawn.

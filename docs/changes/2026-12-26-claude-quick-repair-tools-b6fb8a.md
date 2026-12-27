## Changelog

### 2026-12-26: repair a model by hand in the 3D Splitter

- **Smooth a spot stops at folds and colours.** Only the panel beside a fold, seam or colour border is evened. A fold shorter than three times the radius of the spot counts as a dent and goes. One switch turns the stop off.
- **Brush the shape** (new, step Prepare): Smooth, Fill a dent, Flatten, Sharpen fold, Puff up, Press in, Pull and Protect, with size and strength, live while dragging. Each stroke is undone by itself. All but Sharpen stop at folds and colours, with a switch; left and right can be brushed alike. What Protect covers is striped and does not move.
- **Protected places hold for other tools too**: Smooth a spot, Rebuild a patch and Touch up colours leave their shape and colour alone, and each shows a line with Clear. Jobs for the whole model still change them. Protection ends when another model is opened and is not saved with the design; a step made with it keeps it.
- **Rebuild a patch** (new): a crumpled place is drawn round, taken out and grown again from what is round it. Before and After, then Keep it or Take it back.
- **Join, Cut out and Keep the overlap with an opened 3D model** (3D Editor, with the model and other parts chosen; refused before). The colours stay, new faces take the colour of the shape that made them, and one Undo brings the parts back. The result is one model of triangles, which is said beside the buttons. Print marks that a file had set on single triangles go.
- Points are only moved by brushes, so a closed model stays closed and each triangle keeps its colour. A stroke is saved with its sizes and made again the same way.
- Engine: `folds.ts`, `brush.ts`, `brushSession.ts`, `rebuild.ts`, `protect.ts`, `joinShapes.ts` in `packages/mesh`; `commands.joinModel` in `packages/document`. App: `sculpt.ts`, `sculptDesk.ts`, `SculptPanel.tsx`, `RebuildPanel.tsx`, `shapeWork.ts`, `keptDesk.ts`, `KeptLine.tsx`, `state/joinModel.ts`, `ui/JoinModel.tsx`. Numbers: `splitterDefaults.folds` and `.brush`.

## Test results

### 2026-12-26: repair a model by hand

- Engine, document, render and defaults unit tests: 1,393 of 1,395 passed in the full run. The other two only ran out of time on a busy PC: `hollow.test.ts` passed alone within its limit; `unseen.test.ts` ("comes straight off downwards so") also ran out of its 60 s alone (71 s) and passed alone with a longer limit given on the command line. The test itself is unchanged, and it was not timed on main.
- App unit tests: 1,241 passed, 4 skipped. Typecheck, eslint and build clean.
- Browser tests (Chrome): the neighbouring specs `touch`, `stripe`, `ready`, `model-split`, `simple-properties`, `inspector` and `mesh-paint` passed, and so did all of `sculpt`. `join-model` (Join, Cut out, Keep the overlap, both themes; parts that stand apart are refused) passed three times over.
- Smooth, 40 full strokes on two dense figures: volume changed by -0.026 % and -0.027 % (plain averaging: -0.33 % and -0.21 %).
- Join and Cut out with a ball on two dense figures: 5 to 8 s, closed results, all but 2 of the triangles further off identical (827,881 and 734,240 compared).
- Protect with Rebuild a patch on the same two: none of 211 and 811 protected points moved.
- Not tested: printing, models of a million triangles, and the colours after Done on a coarse model with a picture.

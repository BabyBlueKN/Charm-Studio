## Changelog

### 2026-12-29 Drawing a curve by hand: true to the dots, and quicker

- Snap to edges keeps to the groove two dots lie in. Before, the line left it for a deeper groove 3 mm beside it and came back at the next dot.
- A dot shows where it will lie as soon as it is put down, and stays there. What comes later no longer moves it, and the line between dots away from a change stays the same to the last bit.
- Where the line would cross itself, only the pieces that cross are drawn without the snap. Before, one crossing took it from the whole line.
- No dot where the hand does not see it: with Look inside a click goes past the back of the skin, a dot is not drawn to an edge that is cut away or hidden, and nothing is put on a part that was hidden while the click was worked out. The click and the line now mean the same pixel; they were half a pixel apart.
- Undo and Redo bring back Snap to edges and the line along grooves as they were, together with the line. Turning Snap to edges on for a closed loop is one step with the tidy line.
- Edit: with Look inside, the face of the cut is no side of a part. Working plane, Measure, Place on a side and choosing a side leave it alone, and the first three say why.
- A new piece of the line comes several times faster on a large model, and a part is made ready for it when the tool opens. The search goes towards the next dot and looks only where a way can still be shorter; the line is pulled straight from the way nearest to it, and only what changed is laid out again. Every point near a line is asked whether it lies on an edge: a first version asked only one for each 0.3 mm, lost points of narrow grooves, and the line then took another way.

## Test results

### 2026-12-29 Drawing a curve by hand

- Each of ten findings of an independent audit has a test on small made-up shapes or on the store with a made-up worker that failed before the change (speed is measured, not tested): the groove both dots lie in, dots that stay, one crossing, skin that faces the viewer, places that cannot be seen, the same pixel, a part hidden meanwhile, Undo of the two switches, and the face of a cut.
- The straight way between two dots is the same to the last bit as before on the test sheet, with the old search and with the one towards the second dot.
- A narrow groove on a dense made-up sheet has the same edges, and the line along it is the same, whatever order the points of the model are in; with one point asked for each 0.3 mm 167 places differed.
- In the app itself, by real clicks (`curve-edges.spec.ts`): dots and the line between them stay on the same pixels while more dots are put down, and Undo after Snap to edges was turned off brings back the switch and the line.
- Speed on a made-up sheet of 600,000 triangles is in the report of the branch. No slicing and no printing.

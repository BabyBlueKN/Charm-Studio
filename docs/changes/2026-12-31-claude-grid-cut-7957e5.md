## Changelog

### 2026-12-31: A figure larger than your printer, cut into pieces that slide together

- New under **Cut straight** in 3D Imagine: **Cut into a grid**. **Fit my printer** works out how many pieces your printer needs, or choose how many side to side, front to back and in layers. Red faces show where it would cut before anything is cut, and the size of the pieces is written beside it. One step to undo.
- The cuts do not lie evenly: each lies where it shows least while every piece still fits the printer. They stay out of the eyes and the mouth and off bare skin where they can, and like the back, folds and lines where a color ends. Each layer has cuts of its own, so a head that fits the printer stays whole while the dress below it is divided; for that there may be a piece more than the printer needs. Where a head is too large for that, the app says in one line that a cut goes through the face.
- Every red cut can be dragged in the picture, or set by a number after a click on it. The sizes of the pieces to both sides stand beside it, with a word when one gets too large for the printer. **Best places again** puts them back.
- Pieces of one layer slide into each other from above, on a rail that is wider at its end than at its root. It is inside, where nobody sees it: the groove opens in a face that another layer covers. Only with a single layer, or where that face has no room for it, as in a skirt below a narrow waist, does it open in the underside. Layers stand on each other and get the usual loose pegs.
- The numbers of the pieces are the order in which they go together, from the bottom up, so that each comes down past the ones before it.
- Where the face between two pieces has no solid room for a rail, or the rail could not be slid in, the joint stays flat and the app says how many there are, for glue. Small bits a cut would leave of a finger or a hem stay with the piece beside them, and so does what is cut off from the main piece of its place, such as half an apple in a hand, as long as the piece still fits the printer and the face between them is large enough to hold it. Where one piece lies in a hollow of another, the app names the two, as they go in together.
- The step is saved with its sizes, so that a saved split comes out the same later. An app from before this change refuses a design that has such a step.
- Not proven in print: the room beside a rail (0.15 mm) and at its end (0.4 mm) are first values.

## Test results

### 2026-12-31: Cutting into a grid

- `packages/mesh/test/gridCut.test.ts` (12 tests): how many pieces fit, closed pieces, rails and grooves that slide and hold, no groove in the skin where there are layers, the underside where a waist leaves no room, slivers and cut-off bits, the order of assembly, a piece in a hollow of another.
- `apps/web/src/split/grid.test.ts` (8 tests): one step to undo, pegs only where they are not in the way, what is said, a saved step read back or refused.
- `recipe`, `newSize` and `keptResults` tests, `npm run typecheck` and ESLint on the touched folders: passed. One browser test, "Cut into a grid", passed in Chrome.
- Three colored figures of about 700,000 triangles, enlarged to 400, 450 and 600 mm: 4, 9 and 24 pieces, each closed and in one body (on the largest, three small ones lie in a hollow of another and are named). In place the pieces fill the figure but for the room in the joints. Every face over 1000 mm2 between two pieces of one layer has a rail. Places the check calls thin or ragged lie where a cut runs out of the skin at a shallow angle.
- Not printed: nothing here proves the fit of a rail.

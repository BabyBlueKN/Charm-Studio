## Changelog

### Cut, erase, group and merge parts of the picture in Cookie Cutter (W-09)

- The 2D picture view has its own tools at the left edge: Select, Cut and Eraser. Nothing has to be done in the 3D Editor any more.
- Cut: draw a line across a piece and it comes apart there. A plain click then picks the part that is not wanted. A closed loop needs two cuts; the first one stays in view until the second frees the part between them. Works on traced shapes and on drawn lines, so "Make lines" is not needed first.
- Eraser in three sizes. It changes only the chosen piece when it passes over it, otherwise whatever it meets.
- Group, Ungroup and Merge in the properties panel and the right-click menu. Copies of a group are a group again. Merge also accepts drawn lines; they become shapes.
- The tools split a picture that is still one block by themselves.
- Pieces that touch, such as the parts of a cut, are built as one solid with the outline the shape had before (`contours/seams.ts`). Where pieces of one depth meet only at a point, a 0.08 mm wide bridge joins them. Before, a stamp with touching pieces was built with inner walls and an open print mesh. Touching pieces of different depths are kept 0.08 mm apart (`stampDefaults.depthStepGapMm`); pieces that really overlap are still refused.

## Test results

### Cut, erase, group and merge (2026-12-16, Windows, Chrome)

- Unit and kernel tests: 1050 passed, 5 skipped. New: `slice.test.ts` (contours), `cutPieces.test.ts` (kernel: a cut piece gives the volume of the whole piece and a closed STL, also with two depths, for pressed and raised pictures) and cases in `designOps.test.ts`.
- Goat picture, pressed and raised: cut straight and at a slant, the STL has no open edges and the volume is the uncut stamp's (14,887 and 17,076 mm³).
- Browser: `picture-tools.spec.ts` (6 tests) from a first visit: cut and delete, a loop cut twice, the eraser, group and merge, the goat, and the tools in a narrow view, light and dark, with no WCAG A/AA violations. The 2D view, simple panel, jumpsuit, shortcuts and visual tests pass; the new tests and the simple panel also with Verdana.
- An independent review, in two rounds, found 18 points. The main ones were a broken solid after a cut, after several cuts, and where pieces meet only at a point. Sixteen are fixed. Two stay: a drawn line keeps its round end after a cut, so it reaches half its width past it; and a cut exactly along an edge can separate more than was drawn (22 of 20,000 made-up shapes on a grid, none of 20,000 others).
- Random cuts of a shape with curves and holes: 318 with one depth and 160 with mixed depths all give a closed STL (29 and 34 were broken before the second round). In 700 further cases with mixed depths one STL lacks a triangle without area on a straight edge; nothing is open there. The volume can differ by up to 0.2 % where the walls' slope is already reduced for lack of room. 400 random designs with separate pieces build exactly as before.
- Not done: no stamp with cut pieces was sliced or printed, and how a slicer treats the 0.08 mm gap is not checked.

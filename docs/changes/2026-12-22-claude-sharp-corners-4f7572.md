## Changelog

### 2026-12-22 Draw dots: sharp turns stay corners

- **3D Splitter, Draw dots:** where the line turns by 55° or more at a dot, the dot stays a sharp corner, on the model and in the cut. Between corners the line is smooth: through every other dot it goes in a curve. Without a groove to follow, it runs straight over the surface from dot to dot, not along the steps of the triangles. This was the part of CX-45a that was not met.
- **Cuts kept before** are made again exactly as they were. A new cut along drawn dots that is not flat keeps `cleanup: 7` with its step (`DRAWN_CLEANUP` in `recipe.ts`); a step without it is cut along the line of then. Versions from before refuse a project with such a step, instead of cutting it along another line. `CLEANUP`, the number of splits by object and colour, stays as it is. A flat loop is kept as a straight cut, as before.
- **Code:**
  - `packages/mesh/src/seam.ts`: `SeamSizes.cornerDeg` (55; 0 is the line as before) and `Seam.corners`. Each stretch between dots is pulled tight over the skin, first in coarse steps, then in fine ones; stretches of 3 mm or more along a groove are kept and made smooth as before. The turn at a dot is measured flat against the skin there.
  - `packages/mesh/src/curveCut.ts`: `cutAlongLoop` takes the corners of the loop and keeps them when it goes round in even steps. Without them it cuts as before.
- **Limits:**
  - Only dots can be corners. Where a groove itself bends between two dots, or a dot moves into it beside the bend, the line is still rounded there. Put a dot at the bend.
  - A turn just under 55° is a curve and one just over it a corner, so the line changes its look as a dot is dragged past that.

## Test results

### 2026-12-22 Draw dots: sharp corners

- New `packages/mesh/test/seamCorners.test.ts` (6 tests):
  - on a flat plate of 0.7 mm triangles, turns of 56°, 60°, 75°, 90°, 120° and 150° at 24 rotations each: all kept within 1°, over two points either side of the dot (before: a 90° turn came out as 46° to 107°);
  - turns of 10°, 30° and 54°: no corner, no sharp bend, and the line still goes through the dot;
  - on a ball of 12 mm radius, at three places and eight rotations: 60°, 90° and 120° kept within 5°; 0° and 30° no corner; the line within 0.1 mm of the ball;
  - a crease with a 90° bend and a dot at the bend: the line stays in the crease and keeps the corner;
  - a cut round a post through six corners: the cut face reaches each corner within 0.1 mm.
- New `apps/web/src/split/worker.drawn.test.ts`: two drawn cuts made the old way give the same points and volumes, by a hash, as the code of main (b80c4328), which was run on the same test.
- `recipe.test.ts`: the number is kept and read, other numbers are refused, and a step from before is read as it was. The reader of main (b80c4328) refuses the new step (run by hand).
- Time for a loop of 8 dots on a ball of 2.07 million triangles, one run each: 3.4 s before, 3.4 s now. Most of it is finding the way between the dots, which is unchanged.
- No physical prints or slicing.

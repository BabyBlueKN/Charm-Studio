## Changelog

### 2026-12-22 Draw dots: sharp turns stay corners

- **3D Splitter, Draw dots:** where the line turns by 55° or more at a dot, the dot stays a sharp corner, on the model and in the cut. Between corners the line is smooth: through every other dot it goes in a curve. Without a groove to follow, it runs straight over the surface from dot to dot, as a thread drawn tight, not along the steps of the triangles; over the rim of an ear or a fin too, never through it. This was the part of CX-45a that was not met.
- **Loops over a thin ear:** a loop drawn like an arch over an ear is cut across the ear. The flat floor, and the test whether a loop is flat, no longer go by the plane nearest to the points where that lies along the ear (`planeRound` in `seam.ts`): such a loop was refused, or offered as a flat cut that slices the ear. Only for new cuts.
- **Cuts kept before** are made again exactly as they were. A new cut along drawn dots that is not flat keeps `cleanup: 7` with its step (`DRAWN_CLEANUP` in `recipe.ts`); a step without it is cut along the line of then. Versions from before refuse to read such a step, say that a newer version perhaps made it, and open the model without its cuts as a copy, instead of cutting along another line. A field of its own would not do: they let an unknown field on this step pass. `CLEANUP`, the number of splits by object and colour, stays as it is. A flat loop is kept as a straight cut, as before.
- **Code:**
  - `packages/mesh/src/seam.ts`: `SeamSizes.cornerDeg` (55; 0 is the line as before) and `Seam.corners`. `packages/mesh/src/straight.ts` (new) finds the line between two dots on the triangles themselves: the strip of triangles it goes through is laid flat, the shortest way through it taken, and the strip led round the other side of a corner where that is shorter. Points lie 1 mm apart, and closer where the line goes over a rim. Stretches of 3 mm or more along a groove are kept and made smooth as before. The turn at a dot is measured flat against the skin there.
  - `packages/mesh/src/curveCut.ts`: `cutAlongLoop` takes, for a loop drawn by hand, its corners, which it keeps when it goes round in even steps, and the way across it. Without them it cuts as before.
- **Limits:**
  - Only dots can be corners. Where a groove itself bends between two dots, or a dot moves into it beside the bend, the line is still rounded there. Put a dot at the bend.
  - 55° is a hard limit: a turn of 54.9° is a curve that turns 11° over two points either side of the dot, one of 55° a corner of 55°.
  - On a model of very few, large triangles the line can go the longer way round a corner. Of random pairs of dots on boxes of 12 triangles, a cylinder of 16 sides, a block with a hole and two joined blocks, 6 to 12 in 100 were more than 2% too long; the longest was 1.76 times the shortest way.
  - Two dots less than about a millimetre apart at a corner share its turn, and neither may count as a corner. On a rough surface (bumps of 0.3 mm on a ball of 20 mm) with Follow grooves on, dots snap into the bumps: 10 of 12 corners of 90° were kept, and 3 of 12 turns of 20° became corners. With grooves off all were right.

## Test results

### 2026-12-22 Draw dots: sharp corners

- New `packages/mesh/test/seamCorners.test.ts` (10 tests):
  - on a flat plate of 0.7 mm triangles, turns of 55°, 56°, 60°, 75°, 90°, 120°, 150° and 175° at 24 rotations each: all kept within 1°, over two points either side of the dot (before: a 90° turn came out as 46° to 107°);
  - turns of 10°, 30° and 54°: no corner, no sharp bend, and the line still goes through the dot;
  - on a ball of 12 mm radius, at three places and eight rotations: 57°, 90°, 120° and 175° kept within 1°; 0°, 30° and 53° no corner; the line within 0.1 mm of the ball;
  - a crease with a 90° bend and a dot at the bend: the line stays in the crease and keeps the corner;
  - ears and fins 1, 2, 4 and 6 mm thick, dots on both sides: no step of the line lies more than 0.15 mm off the skin, and on the fins its length is within 0.2 mm of the shortest way worked out by hand;
  - a belt round a box of 12 triangles has the length worked out by hand; a corner whose dot is there twice stays;
  - arches over ears 3, 4 and 5 mm thick on a ball, which were refused or called flat along the ear: all cut across the ear;
  - a ball with one triangle, and with every 20th, turned over: 40 loops each come to an end; a closed loop of fewer than three places stays open;
  - a cut round a post through six corners: the cut face reaches each corner within 0.1 mm.
- New `apps/web/src/split/worker.drawn.test.ts`: two drawn cuts made the old way give the same points and volumes, by a hash, as the code of main (b80c4328), which was run on the same test. A new cut gives the same again after its project is written out and read.
- `recipe.test.ts`: the number is kept and read, other numbers are refused, and a step from before is read as it was. The reader of main (b80c4328), run by hand on the same steps: refuses `cleanup: 7`, reads a step without it, and also reads one with an unknown field.
- Time for a loop of 8 dots on a ball of 2.07 million triangles, two runs each: 3.5 and 4.7 s before, 5.4 and 5.6 s now.
- Full checks with main up to #199 and CX-45a merged in: Chrome on the dev server, model-split, clean-split and a11y, 54 of 54; on the production build, model-split, 48 of 48. All unit tests: 1805 passed, 7 skipped, 3 failed on time limits while run together (two in packages/kernel, Enhance on 90 000 triangles); those three files passed when run one at a time. The right-click fix of CX-45a came in after that, and these were not run again.
- Three rounds of independent review: the first two asked for changes, the third accepted. Not covered by it: the browser, the build, scanned models, and thin ears with Follow grooves on.
- No physical prints or slicing.

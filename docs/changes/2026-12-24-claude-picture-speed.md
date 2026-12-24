## Changelog

### 2026-12-24 - Pictures come in quicker, with the same outlines (W-64, W-68, W-12)

- **A picture is in after a third to a half of the time**, with exactly the same lines. A drawing with many small parts, which took about half a minute on a busy computer, takes about 12 seconds.
- **While a picture comes in, the window says what it is doing**: finding the outline, making thin lines wider, keeping lines apart, smoothing the edges, working out and fitting the size. The page stays usable. Cancel, another picture or another size stops the work at once; before, work that nobody wanted any more ran to its end first.
- **Thickness and smoothness for all lines of a picture at once** take between a third and three quarters of the time, with the same result.
- **One step of the height slider is quicker again**: the foot of the raised lines is worked out in about half the time.
- **Ungroup at other cookie sizes**: a line no longer keeps a fine hair of its neighbour at a corner, and the lines together have the same walls as the drawing.
- A piece that Ungroup took apart is remembered once, in the design, and no longer a second time while the app is open. Files are the same as before, and old files open as before.

## Test results

### 2026-12-24 - Pictures come in quicker, with the same outlines (W-64, W-68, W-12)

Two sample drawings and three made-up pictures full of spots (large, middle and small spots), 65 mm. The computer was busy all the time, so the work is counted as well: the clipper is the part that joins, cuts and widens outlines. It runs about as often as before and gets the same points; each run takes a half to a fifth of the time.

| Picture | Widening the lines, before | now | Runs of the clipper, before | now | In the app, chosen to ready, before | now |
|---|---|---|---|---|---|---|
| First drawing | 4.6 s | 1.9 to 2.6 s | 1660 | 1778 | 8.0 s | 4.9 to 5.9 s |
| Second drawing | 27.5 s | 7.2 to 8.9 s | 10,725 | 11,681 | 29.0 s | 10.0 to 11.6 s |
| Large spots | 14.7 s | 4.1 to 4.5 s | 2392 | 2486 | 23.4 s | 12.0 to 15.4 s |
| Middle spots | 39.9 s | 8.6 to 10.8 s | 3960 | 4203 | about 60 s | 21.8 s |
| Small spots | 218 s | 35 to 45 s | 11,556 | 12,099 | about 233 s | 63 s |

- **Causes and what was done.** (1) At every height the clipper went through all the edges it had open, and sorted and compared them again; it now goes on from where it was, with numbers in rows instead of objects (`packages/contours/src/sweep.ts`). (2) The app widened the lines at sizes that were no longer wanted, and checked every size it tried; it now stops at once and checks only the size that is kept. (3) For many pieces every line was cut against all others; now only against those near it, while the clipper still stops at the heights of the others, which keeps the result the same to the last digit. (4) The band around a line, which makes its foot, was joined from thousands of small shapes; it is now drawn as one outline.
- **The same outlines.** The raised lines, the footprint and all that is reported about them are the same to the last digit for all five pictures, and so are all 25 pieces and all 40 lines of the second drawing made thicker, thinner and smoother. `same-outlines.test.ts` and `apps/web/src/state/piecesWork.test.ts` hold this to 0.001 mm against results stored before the change; `sweep.test.ts` compares with the clipper itself, ring by ring, for tangles and edges on edges.
- **The foot is not the same to the last digit.** Cut level at ten heights, first and second drawing: areas within 0.0007 %, outlines within 0.006 mm but for 8 places at the most, each under 0.003 mm² large, where three or more curves meet; there up to 0.05 mm. 92 drawings of the library at 50, 65 and 100 mm: volume within 0.0001 %, edges drawn on the walls 3625 and 3627 mm in all. The band is tested against its own pieces for 24 lines made by chance (`footWork.test.ts`).
- **Tests that fail when it becomes slow again** count points and edges, a tenth above what was needed on that day: the import of three pictures, thickness, smoothness and opening the sliders for 40 lines, and the foot of a whole drawing.
- All lines of the second drawing after Ungroup, in Node, edges in millions: thickness 6.3 to 2.4 s (131 to 75), thinner 0.70 to 0.48 s, smoothness 6.7 to 4.5 s, opening the sliders 7.4 to 5.0 s. As 25 whole pieces there is hardly any gain: smoothness 5.6 s before and now.
- HEIGHTSTEP
- Ungroup, second drawing at 40, 50, 65, 80, 90 and 100 mm: walls of the pieces together against the drawing 0.0000 %, before up to 0.043 % (80 mm); hairs longer than 0.1 mm that do not belong to the drawing 0, before one each at 40 and 90 mm.
- Longest time the page did not answer during an import: under 0.05 s, before up to 0.08 s; after "Add" 0.13 to 0.27 s, before up to 0.32 s.
- A copy of the pieces that is no longer kept: 188 KB for the first drawing, 352 KB for the second. The memory in the file stays 2 and 14 KB.
- CHECKS
- Limits. Pictures with hundreds of small spots still take longer than 15 seconds (22 and 63), and their 3D view takes minutes. Cutting a picture into strips and doing them one by one would be quicker, but the lines would move by up to 0.24 mm, so it was not done. At 50 mm one line of the second drawing keeps a neck of 0.01 mm where another line covers it.

## Changelog

### 2026-12-23 - The last marks on the lines of stamps made from pictures (W-64)

- **No more dark strokes at the foot of a line.** Where two line ends stand close together, or an inside curve is very tight, the rounding at the foot was cut off where the room ended. It is now made smaller so that it fits, and the wall there is a little steeper. This is for new stamps (`roundFoot` in the stamp's settings); saved designs keep the shape they have, to the last point.
- **Two details that nearly touch no longer take the slope from the whole drawing.** One such place had made every wall of a drawing with many buttons upright and stepped.
- **No notch where one line meets another**, and no hooks, steps or waves where a curve begins at a corner. Small crosses keep their four round arms.
- **A line that had room only on one side is widened without a thin neck** where that is possible.
- **The cookie preview has no hole in the dough** where its rounded rim meets a tight curve of the outline.
- A number box no longer shows the tiny rounding rest of a sum, such as 60.00000000000001 for 60.
- Real corners stay corners, also one that is stored as two points a thousandth of a millimetre apart; that had made the foot around it uneven.
- Lines keep their least thickness, wall slope, depth and the radius of 0.6 mm wherever there is room for them. The manufacturing standard is unchanged. No change to the file format but for the one setting.

## Test results

### 2026-12-23 - The last marks on the lines of stamps made from pictures (W-64)

- All the marks were in the body, or in the outline it is made from; none was only a line drawn by the view. No edge lines were hidden.
- Notches and steps counted in the outline of two sample drawings, for a 65 mm cookie: 1 and 21 as traced, now 0 and 0; 8 and 27 after widening, now 0 and 2.
- Edges drawn on the walls of the raised lines, without those of real corners seen from the top, 65 mm: first drawing 454 to 288 mm in all, of that lying flat (steps) 98 to 2 mm; second drawing 1432 to 142 mm, flat 1187 to 9 mm.
- Volume of the raised stamp at 50, 65, 75 and 100 mm: first drawing -0.28, -0.09, -0.04 and -0.02 %; second -0.57, +1.86, -0.31 and +1.65 %. Where it grew, the walls have their slope and rounding back. All bodies are closed.
- Area thinner than 0.5 mm: first drawing none at any size, before and now. Second drawing, where lines stand too close together to be widened: 18.7 to 17.5, 9.8 to 8.9, 9.9 to 10.8 and 1.6 to 1.1 mm². At 75 mm it is a little more than before.
- The twelve plain cookie shapes at the four sizes: closed and as thick as before. Ten are unchanged but for the grid of 0.0001 mm their outlines are joined on (volume within 0.001 %); the heart and the gingerbread figure differ by less than 0.005 % in volume and have fewer edges on their walls. The gingerbread figure has a few more millimetres of those lying flat at 50, 65 and 75 mm (2 to 4 before, 5 to 10 now).
- The 92 drawings of the library at 50, 65, 75 and 100 mm, from the file to the finished stamp: volume within 0.33 %, edges on the walls 29.9 to 19.8 m in all, steps lying flat 8652 to 379 mm. Area too thin 0.4 to 1.6 mm² at 50 mm (chick, giraffe and llama a little more) and 0.9 to 0.1 mm² at 65 mm; none at 75 and 100 mm. At 50, 65 and 75 mm nine drawings have 5 to 17 mm more edges on their walls than before (giraffe, crown and pencil most); at 100 mm none.
- Time. On a quiet computer, picture to finished set in the app: first drawing 9.8 seconds, second 17.4 (aim: 15). While much other work ran: first drawing 24.5 seconds before, 25 to 28 now; second 52 before, 34 to 46 now. One step of the height slider in the app, quiet, old foot and new foot: first drawing 1.34 and 1.65 seconds, second 2.9 and 3.9 (single steps vary by a third); so a step is slower than before by about a quarter. Widening the lines takes up to about 15 % longer on the second drawing.
- Cutting a new stamp with straight lines twice with the straight cut keeps its volume, as before. A stamp with curved lines (heart, star) fails at the second straight cut with the old foot too; that is an older fault and is not mended here.
- New tests, which fail without the change: no steps in the gentle curves of three ready-made drawings, two line ends 0.1 to 0.6 mm apart, a very tight round corner, two details a few hundredths apart, a corner in two points, a line that meets a wall at a flat angle, small crosses at five angles, notches in a sample drawing, dough without a hole.
- Still to be seen on the second drawing: short dashes in its narrowest wedges, a few fine lines below a small cross in a button, and slightly uneven rims of small buttons.
- Not tested: a print, the phone, Firefox and Safari.

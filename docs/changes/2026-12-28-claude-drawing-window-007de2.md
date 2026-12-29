## Changelog

### 2026-12-28 Draw by hand, see where a click lands, and trace a picture (W-63)

- **Pencil** on the drawing page (key P): hold, draw and let go. The line comes out smooth, clear corners stay corners and straight stretches become straight. End near the start and the shape closes by itself; what was drawn a little past the start is taken off. A line also joins the loose end of another one. One line is one step of undo.
- **Seen before the click:** a word beside the pointer says what it lands on: On this corner, Middle of the line, Joins this line, Level, Upright, Lines up or Closes the shape. A box and a circle show their size while they are drawn. The first corner of a line stands out, and grows when the next click closes the shape.
- **Curve** is now three simple clicks: where it starts, where it ends, then its middle. Before, it asked for the middle of its circle.
- **Trace a picture:** choose, drop or paste a picture and it lies under the drawing. Move it, pull a corner to change its size, set how strong it is, hide it or take it away. It is no part of the cookie or the solid, and it does not leave the browser. It comes back after a reload together with the unfinished drawing; the page says that it goes when the drawing is finished, and when the browser has no room for it.
- Several corners that are chosen move together with the arrow keys.
- No change to the saved file or to a manufacturing value.

## Test results

### 2026-12-28 Pencil, words beside the pointer, Curve and a picture to trace (branch `claude/drawing-window-007de2`)

Windows. Reviewed by another session at caceafee; its four points are done and wait for its second look.

- Unit, `pencil.test.ts` (16 tests): a shaky circle comes out closed, without a kink over 0.5 degrees and within 0.7 mm of the round one; drawn past its start or with a gap of 25 degrees it closes; slow trembling comes out as fewer than 20 curves instead of about 40, and a circle of 6 mm keeps its size within 8 percent; trembling of 4 pixels makes no corners in a heart or a circle, a small eye is round, small squares and triangles keep their corners; 1,500 lines with straight stretches can all be saved, with no middle of a curve further out than the file allows; the stem of a 6 stays; a square gets four straight sides; a heart keeps its two points; a smile stays open; a line joins loose ends; a full drawing says so.
- Unit, `trace.test.ts`, `drawings.test.ts`, `shapes.test.ts`: moving and resizing the picture, keeping it with an unfinished drawing and reading it back, refusing one that does not come from this app, and several corners moved at once.
- Browser, `draw-hand.spec.ts` (5 tests), with the accessibility check: runs on GitHub with the pull request; its result is there.

NOT TESTED: a real pen or touch screen, a real hand (the lines were made up), other browsers, a print.

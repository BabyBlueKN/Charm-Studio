## Changelog

### 2026-12-20 - Enhance, and one part in two pieces (CX-36)

- **Enhance** (owner S2): a new panel in the 3D Splitter. One button makes the selected part (or the whole model) finer and smooth: every triangle becomes four (Loop's rule) up to three times, until most edges are flatter than 8°. Edges sharper than 40° stay sharp, the faces of cuts and their edges stay as they are (so parts still fit each other), and the surface is laid through the points of the model, so a ball keeps its size and small details their height. Each new triangle keeps the triangle it came from, and with it its colour. The panel shows the triangle count; a part that would pass 1,500,000 triangles is refused with a plain message (cut it into smaller parts first). It is one step: undo, redo and reopening work. Settings in `splitterDefaults.enhance`.
- **Divide in two** (owner S10): in Cut straight, choose "Divide in two" and draw a line across the selected part with the mouse. The part is cut there, straight in the way it is looked at; the smaller piece gets the chosen connector across the new face (Automatic, Plug, Rectangles, Peg or None), loose, to be glued, and stands on it while it prints. Faces of earlier cuts stay faces of a cut. It is one step: undo, redo and reopening work.
- Both are saved in the model's steps (`EnhanceStep` with the settings it was made with; `DivideStep` with the line, the way in and the connector) and refused when damaged.

- **Review 1 fixes (Codex, REVISE).**
  - Enhance gives a sound part or none: new points take only the part of the smoothing across the surface, a straight sharp edge stays exactly straight, every move is held to the thinnest triangle next to it, and a result with turned-over pieces or new places where the surface passes through itself is made again more gently, then with fewer steps, and else refused with a plain message (written by a Fable subagent).
  - An enhanced part may not grow into the parts next to it, nor have a fault it did not have before.
  - Divide in two refuses a line that would make more than two pieces, and a line that does not cross the part from outside it to outside it again (said under the button). A quick two-point line counts.
  - Both steps keep the settings they were made with (Enhance: how many steps of finer triangles it took; Divide: the connector sizes), so a saved model is made again the same. Saved steps are checked more strictly: numbers must be numbers, one kind of step each, a line must go somewhere seen along the cut, at most 2,000 points.
  - The hint under Divide says what joins the pieces (or that nothing does), the room around the connector, that the fit is not print-tested, and what to do without a mouse.

- **Review 2 fixes (Codex, REVISE).**
  - **Enhance checks the part as it will be saved.** A file keeps only where each corner is, so two points at one place become one. A part that was closed must stay closed that way, or Enhance changes nothing. A cube and a bar touching along an edge were closed in the app but broken in the saved file.
  - **A connector or a fill never cuts a part into more pieces than it had.** Fill and connect (every split, not only Divide) counts the pieces of each part again at the end and tries again without the connector when one came loose. A plug in a thin layer left a 12.6 mm³ ring loose.
  - **A saved Divide keeps only the connector sizes it names,** each checked as a number or a list as meant. The connector kind and the room around it always come from the step itself.
  - **Saved steps are read with fixed limits,** not the settings of the day.
  - **A long line keeps both of its ends.** It is thinned to at most 2,000 points, so a saved model with one always opens again.
  - **A quick line of two points works.** What a line crosses is found at 25 places evenly along it (one picture of the parts each), however many or few points it has. Before, a long line read 2,000 pictures.
  - **Keyboard:** Divide still needs a pointer. The hint gives Cut straight plus pegs as the way without one; it cannot make a curved division.

- **Review 3 fixes (Codex, REVISE).**
  - **A line across a narrow part is seen.** Besides the 25 places evenly along the line, 25 more are looked at along the stretches of it that cross where the part lies on the screen. A line across a part 4 mm wide, seen from 200 mm, was missed.
  - **A thin part that a connector thickens keeps its connector.** A part that was whole counts as one piece before the connector, however thin. A plate 1 mm thick divided just under its top lost its peg as "unsafe".
  - **The save check of Enhance is faster:** it joins points and pairs edges with the typed tables already used for checking models, instead of text keys.

- **Review 4 fixes (Codex, REVISE).**
  - **A connector is never kept in place of the part.** When adding a connector leaves pieces apart, the piece kept has to hold all of the part; otherwise the connector is left out. A plate 1 mm thick with a thin slot under the line was swapped for its larger peg.
  - **A line across a part that is mostly faces of cuts is seen:** where the part lies on the screen counts its cut faces too.
  - **The save check names the right place** for a triangle whose corners meet.

- **Review 5 fixes (Codex, REVISE).**
  - **However small the part, it is never swapped for its connector:** what may be left behind is at most a tenth of the part, as well as at most 0.05 mm³ plus 0.5 % of it. A piece of 0.048 mm³ was swapped for its plug.
  - **The skin and the faces of cuts are each looked along on their own** when finding what a line crosses (25 places each), so a wide base of cut faces does not thin out the places on a narrow upright.

- **Review 6 fixes (Codex, REVISE).**
  - **A line is also looked along where the skin and the faces of cuts lie together, as before**, so a crossing found that way is not lost now that each is also looked along on its own.
  - **Each place on the line is looked at once**, so a part is not counted more often than it was seen when two of those rectangles are the same.
- **Review 7 (Codex, ACCEPT).** One test follow-up done: the test of the skin and cut faces together now uses where a real divided part lies on the screen (from the review), for a quick line and a long one.

## Test results

### 2026-12-20 - CX-36, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 242 tests. New: `enhance.test.ts` (closed, volume kept, creases and cut faces kept, colours kept, refusal over the budget), `divide.test.ts` (a patch on a ball in two with rectangles; cut only; plain refusal), `recipe.test.ts` (both steps read back, damaged ones refused).
- PASS - Chrome `model-split -g "CX-36"`: Enhance on a faceted ball (360 → 5,760 triangles) and undo; Divide in two on a box along a drawn line and undo.
- Measured (Node, this machine): Enhance of a ball 360 → 5,760 triangles in 0.02 s; 6,240 → 24,960 in 0.03 s; 89,400 → 357,600 in 0.22 s; 703,920 refused at once (one step would make 2.8 million).
- NOT RUN - filament, time and support of divided parts against the part printed whole (Bambu Studio slice); NOT TESTED - connector fit across a divided face (no print yet).

### 2026-12-20 - CX-36 review 1 fixes, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 27 files, 255 tests. New: Enhance on a box with an extra section near one end (was 1.831 mm outside the box, now on it within 0.0001 mm), a box with a 0.1 mm ridge (was 6 self-intersections, now none, volume +0.04 %), a cut ball enhanced (was 9 and 8 self-intersections, now none); a part grown into its neighbour is found; a line across both arms of a U is refused; damaged enhance and divide steps refused.
- Measured: Enhance of a 89,400-triangle ball 0.51 s (was 0.22 s before the safety checks).
- Changed: steps saved by builds of this branch before this fix are made again differently (never released).

### 2026-12-20 - CX-36 review 2 fixes, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 34 files, 283 tests. New:
  - a plug that would leave a ring loose is left out, so each divided piece is one body (fails without the fix);
  - an enhanced cube and bar that touch along an edge is seen as no longer closed when saved;
  - divide sizes of the wrong kind are refused, and others they carry are left out;
  - a line of 2 to 4,000 points is thinned to 2,000 at most, both ends kept.
- PASS - Chrome, CX-36 tests: Divide with a line beside the part (refused, said), a drawn line, and a quick two-point line.

### 2026-12-20 - CX-36 review 3 fixes, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 37 files, 288 tests. New:
  - a plate 1 mm thick on a post, divided 0.019 mm under its top, keeps its peg (fails without the fix);
  - the places looked at along a line include 25 where it crosses a part 30 pixels wide that the 25 even places miss; a line beside the part looks only along itself.
- PASS - tsc, eslint on the changed files; Chrome `model-split -g "CX-36"` (2 tests).

### 2026-12-20 - CX-36 review 4 fixes, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 38 files, 290 tests, but one: "enhances a ball of 90 000 triangles in under a second and a half" took 5.3 s once while a Bambu Studio slice and a Chrome run were going on the same machine; alone it passed twice. Chrome `model-split -g "CX-36"`: 2 passed. tsc and eslint clean.
- New: a peg that would stand apart from a thin piece (the plate with a slot) is left out and the piece is kept, up to 11 mm and at least 60 x 60 x 0.019 mm (fails without the fix).
- Measured on a figure made from an owner's file (eyes, nose, buttons and a bow, each split off with connectors): the first form of the check, which also refused any other loose piece over 0.02 mm³, refused the nose plug; the check now refuses only when more than 0.05 mm³ plus 0.5 % of the part is left behind, and all five keep their connectors.
- NOT TESTED by an automated test: where the part lies on the screen including its cut faces (needs the 3D view), and the place named for a collapsed triangle (the place is not given out).

### 2026-12-20 - CX-36 review 5 fixes, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 38 files, 292 tests; tsc and eslint clean; Chrome `model-split -g "CX-36"` 2 passed. The timing test of Enhance on 90 000 triangles now counts the work of its own thread only: in a full run it also counted the tests of other threads and failed at 5.3 s.
- New: a peg larger than a piece of 0.048 mm³ is left out (fails without the fix); a narrow upright on a wide base of cut faces gets its 25 places (75 in all).

### 2026-12-20 - CX-36 review 6 fixes, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 38 files, 294 tests; tsc and eslint clean.
- New: each place on the line once (fails without the fix); the places of the skin and cut faces together reach an upright between them (looks along the given rectangles; that the 3D view now passes the rectangle of both together is NOT TESTED by an automated test, it needs the 3D view).
- The timing test of Enhance types the thread counter so that `tsc` passes on Node with and without it.

### 2026-12-21 - CX-36 review 7 follow-up, Windows

- PASS - `packages/render/test/thinOut.test.ts`: 5 tests; the together test uses overlapping rectangles of a real divided part (each alone misses the upright, together reach it). Still NOT TESTED by an automated test: that the 3D view passes the rectangle of both together (needs the 3D view); Codex checked it in a reconstructed 3D scene.

### 2026-12-21 - Lead: main merged in after CX-35c, Windows

- The merge conflict in `worker.ts` was comment-only: kept `handOn`, with main's note on skipped colours.
- CI typecheck found `step.object` read on a step that can be a divide (`model.ts`, naming skipped colours). It is now read only from a step that has one.
- PASS - `npm run typecheck`, eslint on `model.ts`, `npx vitest run packages/mesh apps/web/src/split` (25 files, 267 tests).

## Changelog

### 2026-12-22 Draw dots: change the dots until the cut is made (CX-45a)

- **Owner request (2026-12-22, idea from KitCut's "Split ear and hair, add joints"):** the dots of Draw dots can be changed, not only added and taken away from the end.
- **3D Splitter, Draw dots:**
  - **Drag a dot** along the model: it stays on the surface under the pointer. The view does not turn while a dot is dragged. Let go off the model and the dot stays where it last was.
  - **Click the line** between two dots to put a new dot there, in between. This also works on the line that closes the loop, from the last dot back to the first.
  - **Take any dot away** with a right-click on it, or by keyboard. Choose it, by a click on it in the view or in the new numbered row of dots in the panel, then press Delete or Backspace. The panel also has a "Take dot N away" button, for touch. Backspace with no dot chosen still takes the last dot away. Escape lets go of the chosen dot first; the next one stops. After a dot is taken away from the panel, the dot that has its number now is chosen and has the focus, or the one before it.
  - **Undo and redo** go through the changes to the dots one at a time: add, move (a whole drag is one step), put in between, take away, close and take the last away. Use the new undo and redo buttons in the panel, the ones in the top bar, or the usual keys. While drawing dots all of them work on the dots, not on the cuts, and nothing is undone while a dot is being dragged. An assistant's undo then says that it took back a change to the dots, not a cut.
  - **A closed loop stays editable** until the cut is made. Dots can be dragged, put in and taken away while it stays closed. With fewer than three dots left, it opens again.
  - The hint under Draw dots says all this in plain words. The chosen dot is drawn bigger, in blue.
  - Dots and the line can be clicked only where they are in sight, not through the model, and not on a hidden part. The view reads how far away the skin is under the pointer from a one-pixel picture. A dot is hit within 12 px and the line within 8 px of a mouse, 24 and 18 px of a finger.
  - **With See inside on** the dots on the far side show through the faded model and can be taken hold of; it is the one nearest to the pointer, and of dots at one place the one nearest to the viewer. A dot dragged from the far side goes to the side that faces the viewer. A click on the line counts only on the near side, because a new dot is put there. The dots and the line are now drawn after the faded model, so it no longer dims them.
  - Escape held down takes one step back only, here and for whatever else is being set up in the 3D Splitter.
  - While a dot is dragged the line stays as it was; it is worked out when the dot rests for 0.15 s or is let go.
  - **Unchanged:**
    - The line through the dots is still worked out by `seamThrough` in the mesh package. It is not changed here.
    - The format of the dots (`ModelState.dots`, the recipe's `seam.dots`) and the recipe are unchanged.
    - Dots put down some other way, as CX-45b will do from the plan, can be edited the same way. They start with no steps to undo. Each dot must be an array of its own: a dot is told from the others by that.
- **NOT MET: "turns of 55° or more stay sharp".** The spec asks for it, and it needs a change in `packages/mesh/src/seam.ts`, outside this change. The line follows the edges of the model's triangles and is then smoothed, and nothing in it looks for sharp turns. Examples measured on a flat plate of 0.7 mm triangles, over two points either side of a dot (examples, not limits): a 60° turn came out as 30° to 76°, a 90° turn as 46° to 107°. A 90° corner of a groove between two dots came out as 71° at its sharpest.
- **Met:** smoothing never moves a dot; `seamThrough` keeps each as a fixed point of the line. With Follow grooves on, a dot within 3 mm (`snapMm`) of a groove is taken into it when the line is worked out: the line goes through the groove, and the dot stays shown where it was put.
- **Limits:**
  - A loop that lies flat is set up as a straight cut by Cut along the loop. From then on the plane is moved, not the dots, as before.
  - A finger held still on a dot does not take it away; the panel's button does.
- **Code:**
  - The new `apps/web/src/split/dotEdit.ts` holds the plain edits to the dots and the undo and redo steps.
  - The new `packages/render/src/dotsHit.ts` lists the dots and pieces of line near the pointer, and tells the gap between two dots a piece of line is in: the first dot is the first point of the line, and the others are matched in order, all together as near as they can.
  - `PartsView` gains the events `onDot`, `onDotDrag` and `onSeamInsert`, `setSeam(…, { chosen, through })` and `dotsShown()` for tests. A drag that has moved always ends with one closing event, however it ends. Pictures of one pixel reuse their materials.
  - In `model.ts`:
    - `ModelState.dotEdit` holds the steps and the chosen dot. They belong to the dots whose `points` array they were made for.
    - Edits wait for the worker one after the other. Each keeps hold of the dot it was meant for, not its number, and does nothing if that dot is gone. An edit to one model never reaches the next.
    - What a line was worked out for is kept with it. Cut along the loop works the line out again when it is not the one for the dots as they are, and refuses if it still is not.
  - The dev hook `window.__charmStudio.splitter.dots()` and `dotsShown()` report the dots, the line and the chosen dot.

## Test results

### 2026-12-22 Draw dots editing (CX-45a)

- New `apps/web/src/split/dotEdit.test.ts` (8 tests). They check:
  - add, move, put in between and take away, without changing the list they were given;
  - putting a dot on the closing line;
  - a closed loop stays closed with three or more dots and opens with fewer;
  - taking the last dot away opens a closed loop first;
  - a dot that is not there changes nothing;
  - five edits undone one at a time and redone;
  - a new edit after an undo drops the redo steps;
  - at most so many steps are kept.
- New `packages/render/src/dotsHit.test.ts` (7 tests): dots and pieces of line in reach, nearest first; more reach for a finger; the closing piece only on a loop; the right gap where a groove drew the line away, and with the first dot shown up to 8 points back along the closing side.
- New `apps/web/src/split/dots.test.ts` (16 tests), with a worker that takes its time. They check:
  - Escape with and without a chosen dot;
  - Backspace twice on one dot; two dots taken away while another edit waits; a dot taken away after a drag still on its way;
  - dots put into several gaps, two into one gap in order, by a line that is out of date, and into a gap whose dot is gone;
  - a drag as one step with undo and other edits ignored; a drag that never ended; a place not found during a drag; dots put down by code during a drag;
  - the line worked out only at rest and at the end of a drag; never cutting along a line of other dots; no message in the next model.
- Two new Chrome e2e in `model-split.spec.ts`, on a ball. On both builds they check by what is shown.
  - The first: drag, a dot put on the line, right-click, undo and redo of each, the closed loop edited, then cut into two parts; axe passes. On the dev server also, from the readings there: the dragged dot lies on the ball, every dot lies on the line (0.01 mm), and the line turns more than 55° at the dots of that one wide loop, which is no proof for every turn (see NOT MET above).
  - The second: Escape keeps the dots, then stops; a right button pressed on one dot and let go on another, and a menu over a dot with no press on it, take nothing away; a drag the page loses hold of ends and does not block the next; the focus after Delete, Backspace and the button; undo and redo in the top bar; a dot on the far side taken hold of with See inside on and not with it off; dots of a hidden part.
- Results:
  - With #197 merged in: Chrome on the dev server, model-split, clean-split and a11y, 54 of 54; on the production build, model-split, 48 of 48. The two Draw dots tests are among both.
  - All unit tests: 1787 passed, 7 skipped, 4 failed on time limits while run together (two in packages/kernel, Enhance on 90 000 triangles, rough places on 400 000). This change touches neither package. Run again one file at a time, the four files passed.
  - #198 and #199 (hosting server, CI groups) were merged in after that; they touch nothing of the app. The tests of the hosting server pass.
  - CI on Linux then found a fault that Windows does not show: a dot was taken away as soon as the right button was pressed on it, because Linux (and macOS) asks for the menu at the press. It is now taken away when the button is let go on the same dot. The browser test asks for the menu at both moments: it failed before the fix, and both Draw dots tests pass after it (Chrome, dev server). The other browser tests were not run again on this PC after the fix.
  - Two independent reviews: the first asked for changes, the second accepted. Its seven smaller findings are fixed after it, with tests for the ones that can be tested without a graphics card or a touch screen; those last fixes have not been reviewed again.
  - Typecheck and eslint clean.
- Not tested: a real finger on a touch screen, an assistant's undo while dots are drawn, and Follow grooves on a model with grooves in the browser.
- No physical prints or slicing.

## Changelog

### 2026-12-22 Draw dots: change the dots until the cut is made (CX-45a)

- **Owner request (2026-12-22, idea from KitCut's "Split ear and hair, add joints"):** the dots of Draw dots can be changed, not only added and taken away from the end.
- **3D Splitter, Draw dots:**
  - **Drag a dot** along the model: it stays on the surface under the pointer. The view does not turn while a dot is dragged. Let go off the model and the dot stays where it last was.
  - **Click the line** between two dots to put a new dot there, in between. This also works on the line that closes the loop, from the last dot back to the first.
  - **Take any dot away** with a right-click on it, or by keyboard. Choose it, by a click on it in the view or in the new numbered row of dots in the panel, then press Delete or Backspace. The panel also has a "Take dot N away" button, for touch. Backspace with no dot chosen still takes the last dot away. Escape lets go of the chosen dot first, then stops.
  - **Undo and redo** go through the changes to the dots one at a time: add, move (a whole drag is one step), put in between, take away, close and take the last away. Use the new undo and redo buttons in the panel, or the usual keys. While drawing dots, the usual keys work on the dots, not on the cuts.
  - **A closed loop stays editable** until the cut is made. Dots can be dragged, put in and taken away while it stays closed. With fewer than three dots left, it opens again.
  - The hint under Draw dots says all this in plain words. The chosen dot is drawn bigger, in blue.
  - Dots can be grabbed only where they are in sight, not through the model. The view reads how far away the skin is under the pointer from a one-pixel picture. A dot is hit within 12 px and the line within 8 px of a mouse, 24 and 18 px of a finger.
  - **Unchanged:**
    - The line through the dots is still worked out by `seamThrough` in the mesh package. It is not changed here.
    - The format of the dots (`ModelState.dots`, the recipe's `seam.dots`) and the recipe are unchanged.
    - Dots put down some other way, as CX-45b will do from the plan, can be edited the same way. They start with no steps to undo.
- **Smoothing (checked, not changed; `packages/mesh/src/seam.ts`):**
  - Smoothing never moves a dot: `seamThrough` keeps each dot as a fixed point of the line.
  - **Open: turns of 55° or more do not reliably stay sharp.** Measured on a flat plate of 0.7 mm triangles, over two points either side of the dot: a 60° turn at a dot came out as 30° to 76°, a 90° turn as 46° to 107°, depending on how the line lies to the triangles. The line follows the edges of the triangles, and nothing in it looks for sharp turns. A 90° corner of a groove between two dots came out as 71° at its sharpest. This needs a change in the mesh package.
  - With Follow grooves on, a dot within 3 mm (`snapMm`) of a groove is taken into it when the line is worked out: the line goes through the groove, and the dot stays shown where it was put.
- **Limits:**
  - The top bar's undo and redo buttons are lit by the cuts, not the dots. With no cut made they stay grey while drawing dots; the panel's buttons and the keys work.
  - A loop that lies flat is set up as a straight cut by Cut along the loop. From then on the plane is moved, not the dots, as before.
  - A finger held still on a dot does not take it away; the panel's button does.
- **Code:**
  - The new `apps/web/src/split/dotEdit.ts` holds the plain edits to the dots and the undo and redo steps.
  - The new `packages/render/src/dotsHit.ts` finds the dot or the piece of line under the pointer, and which gap between two dots a piece of line is in.
  - `PartsView` gains the events `onDot`, `onDotDrag` and `onSeamInsert`, `setSeam(…, { chosen })` and `dotsShown()` for tests.
  - In `model.ts`:
    - `ModelState.dotEdit` holds the steps and the chosen dot. They belong to the dots whose `points` array they were made for.
    - New functions: `chooseDot`, `deleteDot`, `deleteChosenDot`, `insertDot`, `dragDot`, `undoDots`, `redoDots` and `dotSteps`.
    - The line is worked out for the newest dots only. Edits made while one is worked out wait for it, and Cut along the loop waits for the line of the dots as they are.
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
- New `packages/render/src/dotsHit.test.ts` (6 tests). They check:
  - the nearest dot in reach, never one off the screen;
  - more reach for a finger than for a mouse;
  - the closing piece of the line only on a loop;
  - which gap a piece of line is in, also where a groove drew the line a little away from the dots, and on a loop that comes back near its first dot.
- New Chrome e2e in `model-split.spec.ts`, on a ball. On both builds it checks by what is shown: how many dots there are, and that a click where a dot should be chooses that dot.
  - A dot dragged is under the pointer, and the others have not moved on the screen, so the view did not turn.
  - A click on the line puts a dot in between; a right-click takes the first dot away.
  - Undo of the right-click, the new dot, the drag and the last dot, one at a time, then redo of each, by button and by Ctrl+Z and Ctrl+Y.
  - The loop closed, opened by undo and closed by redo; a dot put on its closing line and dragged; a dot taken away with Delete from the list and with Backspace after a click on it, each undone.
  - Cut along the loop gives two parts; axe passes with the panel open and after the cut.
  - On the dev server only, from the readings there: the dragged dot lies on the ball, every dot lies on the line (0.01 mm), and the line turns more than 55° at the dots of this one wide loop. That is not proof for every turn: see Open above.
- PASS, Chrome: 1 of 1 on the dev server (port 5189), 1 of 1 on the production build. The production build was served on port 4199 by a temporary copy of `playwright.preview.config.ts`, because another program held 4173.
- Not tested: a real finger on a touch screen (the reach for touch is covered by unit tests only), and a seam with Follow grooves on a model that has grooves.

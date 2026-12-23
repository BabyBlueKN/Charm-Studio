## Changelog

### 2026-12-22 Short lessons (W-38)

- **Learn with short lessons:** a quiet link on the start pages of Cookie Cutter and 3D Splitter, and in Help, opens a list of six lessons with a tick at the ones that are done. Nothing opens by itself.
- **The lessons:** make a cutter from a shape, put a name on the stamp, change the size, save the files; split a model into parts, move a cut line. Each has two or three steps. A small card says what to do, a ring marks the control, and the step is done when the person has done it in the app. There is no button to skip on.
- **Own work stays as it is:** a lesson runs in a new design, a practice heart, or a practice figure made of plain shapes. The card leads back to the design or 3D model that was open. A lesson can be stopped and gone on with; it says so when it is in another tab.
- **When a control is not there,** the card says so and offers to start again. It never points at an empty place.
- **Code:** `apps/web/src/lessons`. `lessons.ts` holds the lessons as data: the words, the control of each step, and when it is done. `run.ts` starts, stops and finishes them, `LessonCard.tsx` shows them, `practice.ts` makes what is practised on. A new lesson is one more entry there and a walk in `e2e/lessons.spec.ts`; without the walk that test fails.
- **Fixed on the way:** with a part of a design chosen, its properties lay over an open 3D model in the 3D Splitter. They are hidden there now.
- **Limits:**
  - Only one 3D model can be open. A splitter lesson closes the open one, which stays in Your 3D models with its cuts; steps that were undone cannot be done again after that. While something is half done with it, or it could not be kept, the lesson does not start and says why.
  - Practice designs stay in My designs, and each finished splitter lesson leaves a cut Practice figure in Your 3D models. The practice heart, and a figure that is not cut yet, are used again.
  - A stopped lesson goes on where it was until the page is reloaded; after that it starts again. The ticks are kept in this browser only.
  - The phone page has no lessons.
  - Tested in Chrome. Not tried with a real screen reader, nor by a person who does not know the app.

## Test results

### 2026-12-22 Short lessons (W-38)

- New `e2e/lessons.spec.ts` (Chrome, 7 tests, all passed): all six lessons one after the other in light and in dark, each step really done in the app; at each step the ring is on the control named first, the card covers neither the control nor the edge of the window, and the card passes the WCAG A and AA checks of axe; the ticks after a reload; the open design unchanged after a lesson that was left, stopped and gone on with; by keyboard only at 1024 × 768 with less motion, and the card at 800 × 600; a control that is not there; a ready-made cookie as another way in; an open 3D model with a cut that makes way and comes back.
- New `src/lessons/lessons.test.ts` (8 tests): when a step is done or undone, the words, and the practice figure as one closed solid with the dots on its neck.
- Unit tests under `apps/web/src` in `lessons`, `state`, `ui` and `split`: 372 passed, 3 skipped.
- Related browser tests (a11y, a11y-flow, designs, shortcuts, simple-finish, simple-properties, simple-start, simple-welcome, tabs, workspaces, model-split): 105 of 108 passed. The 3 failures were in simple-welcome: the new link made the start page 26 px too tall at 1024 × 768. It now stands at the end of the sentence above; simple-welcome was run again and all 6 passed. The other files were not run again after that change.
- Typecheck and lint of the changed files pass. The full suite was not run here.

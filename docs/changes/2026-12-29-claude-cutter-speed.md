## Changelog

### 2026-12-29 Shapes and names get their cutter as early as a picture

- The pages for shapes and for names build the stamp, the cutter and, if you want one, the handle while you look at the preview, as the picture page does. Nothing is added to the design before the button is pressed.
- A picture, on the computer and on the phone, has its solids begun as soon as its size is known, while the lines are still being checked.
- On the start page, on the computer and on the phone, the engine and the two picture workers get ready while you choose. A ready-made cookie used to begin with all of them cold.
- No size of the cookie standard was changed.

## Test results

### 2026-12-29 Shapes and names get their cutter as early as a picture

- New tests: a shape, a ready-made cookie and a name are built before the button is pressed and are no part of the design until then (`head-start.spec.ts`); the same set asked for once more goes on being built (`prepare.test.ts`); a page takes over the workers that the start page has ready (`warm.test.ts`).
- Times are not measured yet.

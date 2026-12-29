## Changelog

### 2026-12-29 - Move a seam by dragging a point on it

In Split there is **Move a seam** once a figure is in parts. Choose the part, and its seam shows its points. Drag one: it keeps to the surface and jumps to the color line or groove beside it, and the new line is there at once. Let go, and only that joint is cut again. All other parts stay as they are, and one Undo brings both parts back. It works for planned splits, for cuts made by hand and for files that were opened again.

## Test results

### 2026-12-29 - Move a seam by dragging a point on it

- `seamDrag.test.ts`, 3 tests with the app's own code and its worker: a planned joint with one point moved, where every other part stays the same to the last corner; a joint that cannot be cut without the others, where nothing is cut and the new line waits; a straight cut by hand that becomes a line through the moved point, with names, numbers and a later cut kept, and which can be moved again.
- `seamMove.test.ts` (5) and `seamPlan.test.ts` (5): which stretches of a seam moved, and which cut parted two parts.
- `drag-seam.spec.ts`: the page in light at 1440 px and dark at 768 px, with the check for accessibility.
- Not tested in print. Points are dragged with the mouse, a pen or a finger; the keyboard can choose and remove a point, not move one.

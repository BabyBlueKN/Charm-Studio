## Changelog

### 2026-12-29 - Move a seam by dragging a point on it

In Split there is **Move a seam** once a figure is in parts. Choose the part, and its seam shows its points. Drag one: it keeps to the surface and jumps to the color line or groove beside it, and the new line is there at once, also along that edge. Hold Alt or turn off Snap to edges to put the point anywhere. Let go, and only that joint is cut again. All other parts stay as they are, and one Undo brings both parts back. A straight cut stays straight, with its flat back and its peg: only near the moved stretch its face goes to the new line. It works for planned splits, for cuts made by hand and for files that were opened again. Sides that were laid down by hand stay with both parts, also after Go over the parts; when a side is gone, the page says so.

## Test results

### 2026-12-29 - Move a seam by dragging a point on it

- `seamDrag.test.ts`, 6 tests with the app's own code and its worker: a planned joint with one point moved, where every other part stays the same to the last corner; a joint that cannot be cut without the others, where nothing is cut and the new line waits; a straight cut by hand that stays flat but goes through the moved point, with names, numbers and a later cut kept, and which can be moved again; a line that goes along the edge beside a dragged point, and not with Alt or with Snap to edges off; how both parts were laid by hand, which stays, and a side that is gone, which is said; the points only looked at before going to another tab, after which every seam can still be moved.
- `restsOn.test.ts` (2): what a part stands on, and when a side counts as gone.
- `bentPlane.test.ts` (4): moved 2 mm up, 2 mm down and 3 mm on a thin neck, the edge of the cut lies within 0.12 mm of the line, the other side stays flat, and both parts are closed. A line that was not moved gives the straight cut, to the last corner.
- `newSize.test.ts`, `recipe.test.ts`: such a cut is the same when the file is opened again and at another size; a damaged line is refused.
- `seamMove.test.ts` (7) and `seamPlan.test.ts` (5): which stretches of a seam moved, and which cut parted two parts.
- `drag-seam.spec.ts`: the page in light at 1440 px and dark at 768 px, with the check for accessibility.
- Not tested in print. Points are dragged with the mouse, a pen or a finger; the keyboard can choose and remove a point, not move one.

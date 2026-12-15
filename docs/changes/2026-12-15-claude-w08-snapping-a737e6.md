## Changelog

### 2026-12-15 — W-08: snapping engine v2 in the 2D artwork view

- **One snapping module.** `state/snapping.ts` replaces `state/snap.ts`. It is pure maths in millimetres with no knowledge of the document or the screen, so the 3D gizmo and the sketch editor can use it later. Piece moves, corner resizes (which did not snap before) and dragged line points all go through it.
- **What pieces snap to:**
  - the grid;
  - edges, corners and centres of other pieces and of the cookie outline;
  - path corners and the midpoints of straight parts on other pieces (the steps of a drawn curve do not count as corners);
  - equal gaps between three or more pieces in a row or column, with the equal gaps drawn and labelled;
  - a margin inside the cookie outline (2 mm at first), which follows the real outline, not its bounding box.
- **Line points** also line up with the points before and after them, for level and upright parts.
- **It does not fight the pointer.** Nothing is pulled further than 6 screen pixels, and the nearest snap wins. Holding Alt turns snapping off during the drag. Change in behaviour: the grid now has the same 6-pixel reach, so when zoomed in a piece moves freely between grid lines. Artwork dropped into the view still goes to the nearest grid point.
- **Snap menu** (magnet button in the 2D view's bar): each kind on or off, the grid step and the margin. The grid is the project's own snap setting, the one in the status bar; the rest is remembered in this browser with the other workspace preferences.
- Pieces left out of the stamp are not snapped to. A design without an outline no longer snaps to the bounds of all its pieces, which included the piece being dragged.

## Test results

### 2026-12-15 · W-08 snapping engine v2 (worker session, branch `claude/w08-snapping-a737e6`)

- `snapping.test.ts` (27 tests): every snap kind on moves and resizes, the radius on both sides, Alt, non-default grid steps and margins, pieces out of line, backgrounds and nested pieces, and places already taken. The outline margin is checked with a separate distance calculation, to 1e-8 mm. `workspace.test.ts` covers reading the stored choices.
- `e2e/artwork.spec.ts` "a dragged piece snaps exactly…", with the target piece moved off the grid:
  - a dragged dot lands on the rectangle's edge within 1e-6 mm, and with Alt it goes where the pointer goes;
  - two gaps are equal within 1e-6 mm and both are shown;
  - the dot stops 1.5 mm inside the round outline within 1e-6 mm;
  - a corner resize lands on an edge within 1e-6 mm with the opposite corner in place;
  - keys pressed in the menu do not reach the piece, and the choices survive a reload.
- Speed of one pointer move on a made-up dense design (150 pieces, 3000 target points, a 2000-point outline), measured in Node with other work running: median 2.6 ms for a move and 1.4 ms for a resize, 99th percentile about 6 and 5 ms. Not measured in the browser.
- Full run after merging main (W-10): typecheck and lint clean; Vitest 655 passed, 5 skipped; Chrome 85 passed, 14 skipped, 0 failed.
- Looked at in Chrome (light theme): the menu, the equal gaps and the margin band. Dark theme not looked at.

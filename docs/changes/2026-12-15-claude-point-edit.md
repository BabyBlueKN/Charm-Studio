## Changelog

### 2026-12-15 — Edit lines point by point, and split them

- With one line piece selected, the 2D view shows its points. You can drag a point (it snaps to the grid; hold Alt for free placement), double-click the line to add a point, or double-click a point to remove it. Right-click a line and choose **Split line here** to make two lines meeting there; on a closed line, this opens it at that place. Each change is one undo step.
- The assistant can split a line too (`split_line`).

## Test results

### 2026-12-15 · Point editing (lead, branch `claude/point-edit`)

- `e2e/artwork.spec.ts` (Chrome), new test: turn a 1 mm bar into a line. Then drag its first point 4 mm with Alt, where only that point moves, within 0.0001 mm (mouse-pixel rounding). Add a point by double-click, remove it by double-click, then split the line where the point was: two lines whose ends meet exactly. Four undos restore the line exactly. The 2D view and menu tests: 12 passed.
- `apps/web/src/ai/designCommands.test.ts` (11): `split_line` splits the seam at the requested place into two lines with exact end points.
- `e2e/artwork.spec.ts` (Chrome), new test: an edited design (one piece 5 mm high, a piece moved to x 6.37, a ring made solid) comes back from the autosave after a reload. The design JSON is identical, every piece and the built size are equal, and its pieces are still editable: selecting one and typing a new width works.

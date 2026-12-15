## Changelog

### 2026-12-15 — Workspace W-10: artwork pieces in the object list

- A stamp with editable pieces has an arrow in the object list that opens its pieces under it.
  - The list opens by itself while one of the stamp's pieces is selected, in the 2D view, the panel or the list.
  - Each piece row shows the piece's name, a "group" tag when it is in a group, and its height above the stamp's working face.
- **Piece rows:**
  - **Click** selects the piece; Shift or Ctrl click adds it. This is the same selection as the 2D view and the panel.
  - **Double-click or F2** renames the piece, stored on the piece in one undo step.
  - **Lock** keeps a piece as it is.
  - **Eye** leaves the piece out of the stamp, or builds it again. A piece left out stays listed and editable.
- Locked pieces are now left alone by every piece edit: move, resize, rotate, delete, height and make solid. Before, only some panel buttons honoured the lock.
  - When every chosen piece is locked, the app says so and changes nothing.
  - Folding the stamp row clears the piece selection.

## Test results

### 2026-12-15 · W-10 object list (lead, branch `claude/w10-tree`)

- `e2e/artwork.spec.ts` "object list: artwork pieces under their stamp…":
  - the rows appear on a piece selection;
  - a row click selects the same piece in the 2D view;
  - rename stores the name;
  - a locked piece neither moves nor deletes and a toast says it is locked;
  - leave-out marks only that piece and the stamp still builds;
  - folding hides the rows.
- Full run on the branch: typecheck and lint clean; Vitest 634 passed, 5 skipped; Chrome 84 passed (8.6 min).

## Changelog

### 2026-12-15 — Workspace W-06: drop preview on the stamp in 3D

- While artwork is dragged over the 3D view, the stamp's artwork base under the pointer is outlined in green, and a filled green ghost of the shape shows where it will land. The ghost sits on the base, even with the pointer over raised artwork, and the piece is added at exactly that point.
- A label by the pointer names the piece and the target ("Heart → Probe stamp, artwork base"). Away from a stamp it says "Drop on a stamp"; over a locked stamp it says the stamp is locked.
- Typed text and pictures show the landing point without an outline, because their outline is only made after the drop.
- With PR 72 (selected pieces outlined in 3D) this completes W-06.

## Test results

### 2026-12-15 · W-06 drop preview (lead, branch `claude/w06-drop-preview`)

- `e2e/artwork.spec.ts` "drops…": dragging a heart over raised artwork draws the face outline and the ghost at the base height (backing, to 1e-4 mm); off the stamp there is no preview and the label says so; the dropped piece's centre equals the ghost's centre to 1e-4 mm; the preview is gone after the drop.
- Full run on the branch: typecheck and lint clean; Vitest 634 passed; Chrome 83 passed.

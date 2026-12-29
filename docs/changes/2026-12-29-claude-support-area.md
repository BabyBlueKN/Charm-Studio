## Changelog

### Print: support for a whole face with one click

- While painting support, "Whole area" paints, or clears, the whole face under a click, up to its edges. On a part whose hidden faces are known it ends where these end. One Undo takes it back.
- A click that has to wait for the one before it keeps the brush it was made with, also when another one is chosen meanwhile.
- A part that is let go after the plates were arranged another way stays let go when Undo brings the old way back.
- "Print together with other files" stands on its own line, no longer right against the tick box before it.

## Test results

### One click for a whole face, 2026-12-29

- `apps/web/src/export/supportPaint.test.ts` (7): a flat face with joined and with loose points, the edge of the hidden faces, a round face. `apps/web/src/print/strokes.test.ts`: the brush of the moment of the click. `apps/web/src/print/sheet.test.ts`: let go, then Undo. Browser: `apps/web/e2e/print-files.spec.ts`.
- Not tested in print.

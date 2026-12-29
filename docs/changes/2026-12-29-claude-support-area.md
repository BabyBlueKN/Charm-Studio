## Changelog

### Print: support for a whole face with one click

- While painting support, "Whole area" paints, or clears, the whole face under a click, up to its edges. On a part whose hidden faces are known it ends where these end. One Undo takes it back.

## Test results

### One click for a whole face, 2026-12-29

- `apps/web/src/export/supportPaint.test.ts` (7): a flat face with joined and with loose points, the edge of the hidden faces, a round face. Browser: `apps/web/e2e/print-files.spec.ts`.
- Not tested in print.

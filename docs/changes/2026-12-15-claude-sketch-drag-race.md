## Changelog

### 2026-12-15 — Sketch point drags finish before saving

- The sketch canvas reads an ongoing point drag from a ref, so a click that arrives right after a drag, before the screen updates, can no longer leave a drag half-started. While a dragged point is still being solved the status reads "Moving a point…" and Add/Apply waits, so saving can't keep the position from before the drag.

## Test results

### 2026-12-15 · Sketch drag race (lead, branch `claude/sketch-drag-race`)

- CI flake in `e2e/advanced.spec.ts` (rectangle corner drag) seen twice: status left at 4 degrees of freedom, and the dialog not closing after Save. The CI logs had expired, so the cause was found by reading the code: the pointer handlers read a stale drag state, and Save did not wait for the drag's last solve. The test now also checks that Save shows no error.
- `e2e/advanced.spec.ts` in Chrome: 4 passed; the rectangle-corner test 15/15 on repeat. Vitest, lint and typecheck pass.

## Changelog

### 2026-12-15 — Selected pieces outlined in 3D

- Pieces selected in the 2D view or the pieces panel are outlined on the stamp in the 3D view, at the top of each piece. The same selection now shows in both views.

## Test results

### 2026-12-15 · 3D piece outline (lead, branch `claude/piece-highlight`)

- `e2e/artwork.spec.ts` (Chrome), new test: selecting the 12 × 10 mm rectangle gives one 4-segment outline exactly 12 × 10 mm (within 0.0001 mm), level at the top of its 3 mm artwork above the backing. Clearing the selection removes it. Chrome: the artwork, app and render tests pass (28). Vitest 630 and lint pass.

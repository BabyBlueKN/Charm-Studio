## Changelog

### 2026-12-15 — True colours in the 3D view

- 3D colours now match the colour you choose, also while the shape is selected. The film filter that washed out bright colours is kept for the photorealistic mode only.

## Test results

### 2026-12-15 · True colour (lead, branch `claude/w18-true-colour`)

- `e2e/render.spec.ts` "true colour" (Chrome): nine hex colours on an upward face, plain and selected. Largest difference per channel: 1 of 255 in performance mode, 6 of 255 in quality mode (limit 8). Sides are shaded, so they are darker on purpose.
- Compared with Layerling v1.203.0 in the same Chrome: numbers in `docs/memory/LAYERLING.md`.

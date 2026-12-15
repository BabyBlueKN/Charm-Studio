## Changelog

### 2026-12-15 — View cube

- A cube in the top right corner of the 3D view turns with it. Click a side, an edge or a corner to look from there, drag it to turn the view, or use the house button to see the whole design again. Adapted from the open-source app Layerling.

## Test results

### 2026-12-15 · View cube (lead, branch `claude/w21-view-cube`)

- `packages/render/test/viewCube.test.ts`: sides and Z-up directions, the 12 edges and 8 corners agree from every side they belong to, shortest turn, distance kept, click against drag.
- `apps/web/e2e/view-cube.spec.ts` (Chrome): side, edge, top, drag and home; selection and design unchanged.

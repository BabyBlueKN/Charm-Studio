## Changelog

### 2026-12-29 — Look inside in 3D Imagine and Print

Choose View → Look inside to see a cross-section halfway through the visible parts. Move the slider to see another depth in millimetres, choose a side or turn round. Close or Escape brings back the previous view.

The main view clips the scene and fills each part separately in a darker shade of its cut-face colour. Painted surfaces keep their colours. The range follows parts as they move apart. Small views and plate pictures stay whole. The view adds no modelling operation, project field or export step.

## Test results

### 2026-12-29 — Look inside (self-check)

- Typecheck, ESLint on changed TypeScript files, production build and two plane and range unit tests passed.
- Four Chrome tests passed using a local build with test access to the stores and Playwright serving assets in memory because localhost was blocked. Pixel reads checked solid walls around an empty opening and a 0.25 mm gap between red and blue parts. Also checked both themes, slider movement, turning round, Escape, unchanged Undo counts, six unchanged pictures of a painted split model and an unchanged Print thumbnail for a box.
- 40 subdivided boxes × 30,000 triangles, all intersecting the plane, 1202 × 796 pixels, RTX 2060 SUPER, Chrome with ANGLE D3D11. After ten warm-up frames, 60 animation frame intervals while orbiting gave median 17.6 ms off and 17.6 ms on, p95 18.2 and 18.1 ms. These measure displayed cadence. The renderer uses the existing redraw requests.
- An additional painted split example failed during Print plate preparation with a seam clearance error before any plate was displayed. That combination remains unverified. Stencil parity assumes closed shells. No physical or slicing tests apply to this view change.

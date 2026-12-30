## Changelog

### 2026-12-29 — Look inside in 3D Imagine and Print

Choose View → Look inside to see a cross-section halfway through the visible parts. Move the slider to see another depth in the chosen unit, choose a side or turn round. Close or Escape brings back the previous view.

The main view clips the scene and fills each part separately in a darker shade of its cut-face colour. Painted surfaces keep their colours. The range follows parts as they move apart. Small views and plate pictures stay whole. The view adds no modelling operation, project field or export step.

What is cut away no longer takes a click: choosing, painting, brushing, dots, connectors and text all meet only what is seen, in 3D Imagine, Edit and Print. A click on the cut chooses the part it goes through, but nothing is painted or put there, as it is no surface. Drawing around a place turns Look inside off and says so. The depth is shown in the chosen unit and never as -0.00, and Above has the same way up as the Top button. The older button that fades the model is now called "See through" (it was "See inside"), so that the two are not confused.

## Test results

### 2026-12-29 — Look inside (self-check)

- Typecheck, ESLint on changed TypeScript files, production build and two plane and range unit tests passed.
- Four Chrome tests passed using a local build with test access to the stores and Playwright serving assets in memory because localhost was blocked. Pixel reads checked solid walls around an empty opening and a 0.25 mm gap between red and blue parts. Also checked both themes, slider movement, turning round, Escape, unchanged Undo counts, six unchanged pictures of a painted split model and an unchanged Print thumbnail for a box.
- 40 subdivided boxes × 30,000 triangles, all intersecting the plane, 1202 × 796 pixels, RTX 2060 SUPER, Chrome with ANGLE D3D11. After ten warm-up frames, 60 animation frame intervals while orbiting gave median 17.6 ms off and 17.6 ms on, p95 18.2 and 18.1 ms. These measure displayed cadence. The renderer uses the existing redraw requests.
- An additional painted split example failed during Print plate preparation with a seam clearance error before any plate was displayed. That combination remains unverified. Stencil parity assumes closed shells. No physical or slicing tests apply to this view change.

### 2026-12-29 — Look inside: only what is seen is clicked (self-check)

- Typecheck and ESLint on all changed files passed; new unit tests of the view line past the cut (`cutAway.test.ts`, `lookInside.test.ts`).
- `look-inside.spec.ts`: all six Chrome tests passed on this computer. Of two parts over one another the click, the spot and the brush take the seen lower one; on the cut itself only the part is chosen. The size in inches, no minus before zero, and Above against the way of the Top button.
- By hand, in Chrome with the real tools: two balls cut across, looked into from above, the click now takes the lower part (before: the hidden upper one). A brush stroke on the cut changes nothing, the same stroke on the skin does.
- The test of 1.2 million triangles took over four minutes on GitHub, which has no graphics card. It is now 40 parts of 108 triangles; the large one was measured on this computer only (1202 × 796 pixels, RTX 2060 SUPER): 16.7 ms a frame both off and on, a click 1.3 ms.

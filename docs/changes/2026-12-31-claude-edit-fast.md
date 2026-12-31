## Changelog

### EDIT-FAST — Split to Edit with large colored models

Edit skips the connectivity rebuild when all points are distinct after local rounding. Repeated points still use the existing weld and face-count checks. Split calculates a dominant color only for parts with unpainted faces. Palette matching reuses triangle areas and repeated colors, and Edit writes each display point once per color. The return to Split keeps the existing model and history and converts display colors in a single loop. No change to cut construction, saved data or Undo rules.

## Test results

### EDIT-FAST — generated two-color GLB, 740,000 triangles

From PowerShell run `$env:EDIT_FAST='1'` then `npx vitest run editFast.test.ts --reporter=verbose --silent=false`. Three fresh app windows per run on Windows, Node 26.15.1. The Vitest window harness runs the actual tab transitions and worker jobs in process with structured copies. The test separately runs imported display preparation and mirrors the evaluator keys, message copies and synchronous Three.js bounds. File loading, real browser worker startup, background picking tree, GPU upload, drawing and thumbnails are outside these numbers.

Each pair is wall / process CPU milliseconds. CPU includes user and system time across process threads and has roughly 16 ms resolution here. Zero means below the timer resolution. Job and substep times are nested. The totals were timed directly.

| Step | Before at 3f8cbe478, three runs | After, three runs |
| --- | --- | --- |
| Split bodies | 162/234, 153/202, 147/141 | 76/63, 48/47, 39/32 |
| Edit nodes, including next two rows | 783/1000, 674/1125, 665/937 | 495/703, 467/593, 449/640 |
| Palette and filament matching | 416/562, 385/641, 323/453 | 356/547, 306/437, 312/469 |
| Build and pack nodes | 326/407, 260/453, 298/437 | 85/93, 119/125, 101/125 |
| Whole tab handoff | 1005/1391, 875/1359, 864/1156 | 650/906, 578/703, 554/765 |
| Copy to evaluator | 12/16, 10/16, 14/0 | 13/15, 12/15, 14/78 |
| Mesh and paint keys | 39/31, 41/31, 44/46 | 57/47, 52/48, 52/47 |
| Display mesh and bounds | 237/250, 218/327, 213/235 | 167/188, 199/234, 377/391 |
| View copies and Three.js bounds | 49/62, 50/173, 51/47 | 48/47, 59/172, 57/63 |
| Total through view preparation | 1343/1750, 1195/1906, 1187/1484 | 936/1203, 901/1172, 1055/1344 |
| Unchanged return handoff | 8.4/16, 5.7/16, 7.6/15 | 9.8/15, 8.3/15, 10.5/0 |
| Split display colors | 17.5/16, 12.9/15, 13.4/0 | 6.0/0, 4.4/0, 9.4/15 |

The test compares baseline fingerprints of stored points, indices, paint, display positions, normals, indices and colors, plus the part name and palette. It verifies model and history identity, no file regeneration, re-entry and rename Undo. Smaller tests cover repeated points, collapsed faces, filament ties and seams.

Median handoff time fell from 875 to 578 ms and median CPU from 1359 to 765 ms. Including view preparation, medians fell from 1195 to 936 ms and 1750 to 1203 ms CPU. The return handoff stayed under 11 ms. Key generation and view copies did not improve consistently.

Vitest passed 284 tests across 32 files covering the Split worker, shared model, colors, mesh document, evaluator and renderer. Three optional CHARM_MEMORY tests were skipped. The optional EDIT_FAST benchmark passed separately with both small regressions. The final focused rerun passed 75 checks. ESLint passed on changed TypeScript files. Repository typecheck reported five TS18048 diagnostics at line 14 of a pre-existing ignored zz-seams.test.ts. Typecheck passed excluding only that file. No full suite, build, browser or independent review.

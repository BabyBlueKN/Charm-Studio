## Changelog

### 2026-12-29 One final check of a cut

The splitter measures the kept parts after a cut and shows up to three issues in the parts list, worst first. Show me uses the existing check markers. These notices never reject a cut. The default seam warning is above 0.5 mm. A misplaced patch counts its first row of triangles when it reaches more than 0.3 mm from the requested edge. The warning starts at 4 mm². The worker also reports missing skin, loose fragments, actual smoothing, fallback reasons and the area left behind by an angled seat.

The check samples both new rims at intervals up to 0.1 mm and weights the 95th percentile by length. An earlier rim is excluded. Selection and color cuts use the original triangle groups. Without an ownership mask, a drawn line uses a local tangent estimate of the fraction of skin across it, which is less reliable at folds. A plane uses its signed distance and a divide uses the view along the cut. Paint-only touch-ups have no physical seam, so their distance fields are empty. The check tracks missing area by source triangle and marks the largest deficit. Loose slivers are detached secondary shells up to 1 mm³. The separate print check still looks for attached thin edges.

## Test results

### 2026-12-29 One final check of a cut

- The pure check took 1,261 and 1,318 ms in two Vitest runs on a synthetic 600,000-triangle sheet with a color border, two outputs and a straight seam. Timing excludes fixture construction, cutting and rendering. Complex seams and other hardware can take longer.
- The mesh tests cover the first row, width tolerance, a 6 mm² transfer, partial triangles, transfers both ways, missing skin, a detached sliver, a 3 mm deviation and a clean split. Model tests cover quiet results, names, ranking and the three-message limit.
- 90 tests passed across targeted Vitest runs of cutCheck, model, beforePrint, worker.seams, worker.shell and worker.mouth. Worker spies check one call per kept result for straight, drawn, planned, groove, band, divide, outline, selection, color, inlay and touch-up operations. Forced smoothing failure reports the original edge. The historical mouth signature still matches when the added leftMm2 field is excluded from that legacy comparison and tested separately.
- Typecheck, ESLint on changed files and the production build passed. Vite reported externalized modules, ineffective dynamic imports and large chunks. Self-review only. Browser interaction and independent review remain open.

# Test Plan

## Layers

| Layer | Tool | Location | Runs |
|---|---|---|---|
| Unit (math, document, commands, snapping, alignment, migrations) | Vitest | `packages/*/src/**/*.test.ts` | `npm test` |
| Geometry accuracy (kernel, analytic fixtures) | Vitest + OCCT WASM in Node | `packages/kernel/test` | `npm test` |
| Export validation (independent) | Python 3 + trimesh + numpy, FreeCAD headless when available | `tools/validate` | `npm run validate` |
| End-to-end browser | Playwright (Chromium) | `apps/web/e2e` | `npm run test:e2e` |
| Visual rendering | Playwright screenshots (tolerance-compared) | `apps/web/e2e/visual` | `npm run test:e2e` |
| Performance | Playwright + in-app frame timer | `apps/web/e2e/perf` | `npm run bench` |
| Slicer compatibility (Phase 7) | Bambu Studio CLI | `tools/slicer` | manual/CI on Windows |

## Phase 1 test inventory

- Every primitive: exact volume and bbox vs analytic formula, default and non-default parameters, degenerate parameter rejection (zero/negative sizes, radius > half width).
- Transforms: position/rotation/scale composition; non-uniform scale bbox.
- Booleans: box − centred through-cylinder volume = `w·d·h − π r² h`; union of overlapping boxes; intersect of box and sphere; nested groups; hole-only group.
- Undo/redo: randomised command sequences return to identical state.
- Serialization: round trip; migration from fixture v0 → current; corrupted / hostile JSON rejected.
- Snap/align/distribute math with hand-computed expectations.
- STL export: binary layout, triangle count, independent watertight + volume + bounds checks (±0.01 mm on planar extents).
- STEP export: file parses; independent re-measurement when FreeCAD is available.
- e2e: app loads without console errors; add each primitive; select; edit numeric dimension; undo/redo; group as hole; export STL download produced; save/reload project; autosave recovery.
- Performance: FPS during scripted orbit with 50 primitives; transform commit latency.

## Fixtures
- Analytic: unit cube, 20 mm box, cylinder r10 h20, sphere r10, box-minus-cylinder.
- Permanent cookie fixture "Happy Fullmonth." + teddy bear (Phase 2–4, per spec §18.1).

## Rules
- Tests must pass before a phase is declared done. Failures are recorded, not hidden.
- Results with dates, versions and hardware go in TEST_RESULTS.md.

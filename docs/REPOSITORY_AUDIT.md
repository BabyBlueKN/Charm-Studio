# Repository audit — 2026-12-11

Baseline `dbf7077` (1.1.8), `origin/main`, private GitHub repository. At intake, `main` was the only advertised branch and the open issue and PR lists were empty. Recent Claude-coauthored work includes PNG area editing, cookie preview and text stamp fixes, sparse sketch solving in a worker, cutter caching, and race fixes in export and autosave. The repository cannot reveal work that has stayed local to another machine.

## Implementation and verification

| Area | Classification at intake | Evidence and limitations |
|---|---|---|
| CAD solids, editing and state | Implemented and verified | React/Vite shell over a typed document model. Zustand publishes app state, Immer transactions preserve undo/redo, and OCCT via replicad evaluates editable nodes in a Web Worker. Vitest exercises primitives, transforms, booleans, exact properties, feature history and the kernel evaluator. Operations are scoped to the current node model. |
| Advanced modeling | Partially implemented | `packages/sketch` and `kernel/src/occt/advanced.ts` implement constraints, extrusion, revolve, loft, sweep and applied features. User variables and wider topology picking remain open in [requirements](REQUIREMENTS.md). |
| Persistence | Implemented and verified | `.wcad` JSON validation and migrations through schema 8, IndexedDB projects and tab-coordinated autosave. Unit coverage includes migrations, corrupt data and printing records. No server is involved. |
| Rendering and performance | Implemented and verified for covered paths | Three.js viewport, BVH picking, GPU transform previews, adaptive tessellation, cached meshes and progressive photoreal accumulation. Full path tracing and broad device benchmarks remain open. Bundle output includes 22.94 MB OCCT WASM (7.31 MB gzip) and a 1.40 MB entry chunk (391.85 kB gzip). Prior runtime measurements are in [test results](TEST_RESULTS.md). |
| PNG/SVG import and stamp generation | Partially implemented | Contour worker traces PNGs and parses SVGs, normalizes shape size, checks width/gaps and reinforces thin strokes. PNG supports manual area correction. Clipper2 contour sections feed faceted OCCT solids. Current stamp mode is selected for the assembly, with per-region emboss/deboss classification still open. Latest GitHub CI timed out on the dough-stamp flow, with the earlier failure pinpointing a disabled Add button. The same flow passed locally in Chrome at intake. |
| Typography | Partially implemented | Worker-based HarfBuzz shaping, local font import, Vietnamese fixtures, curved text, stroke analysis and backing contours have tests. Modular interchangeable lettering remains open. |
| Mesh and export | Implemented and verified for covered paths | Exact OCCT evaluation is separate from viewport tessellation. STL, STEP and Bambu project outputs use the export path. Catalog, multi-plate, height ranges and project archive metadata have unit tests. Existing [slicer evidence](BAMBU_COMPATIBILITY.md) is version-specific. |
| Import of existing CAD and Charm DuoLock | Not implemented | The UI imports `.wcad`, PNG and SVG. The handle code provides fin/knob variants. No clip mechanism or approved assembly fixture surfaced in the tracked source and fixtures. |
| CI and deployment | Broken browser gate at intake | GitHub CI runs lint, typecheck, unit tests, Vite build and Chromium, followed by a production CSP smoke test when the browser suite passes. The latest run passed its static/build gates and recorded 43 browser passes, 2 skips, and 1 failure before the smoke gate. Deployment is a static build with a manual hosting step. |

## Risks and next work

- The production app is local-first. Reviewed the SVG, raster, font and project import entry points and the production CSP setup. `npm ci` reported zero advisories. Raster dimension checks follow native decoding, so the 16-megapixel limit cannot bound allocations during decode. A worker isolates the normal decode path from UI work. Resource-limit profiling, parser fuzzing and hosted headers remain open alongside the existing [security review](SECURITY_REVIEW.md).
- The intake architecture text described on-page sketch solving and full path tracing. It now describes worker-based solving and progressive accumulation, matching the checked-in implementation.
- Prioritize browser reliability and persistence coverage first. Then measure geometry and contour worker latency on representative files, and add independent shape and clearance checks where the reference fixtures support them.

## Manufacturing reconciliation

| Area | Current repository | Requested baseline or dependency |
|---|---|---|
| Cutter | Art import uses 65 mm longest dimension. Shape Studio starts at 70 mm. Central cutter defaults are 20 mm high, 3 mm main wall and 1 mm edge, with outside-only taper and a 3 mm lip. | 65 mm baseline, 15 mm height, 1.50 mm wall, 0.35 mm edge and 10 mm outside taper. Studio's current edge slider bottoms out at 0.6 mm. Reconcile as an explicit profile/default decision before changing behavior. |
| Stamp | 4 mm backing, 3 mm raised detail, 5° draft and 0.50 mm min top width agree. Local base reinforcement and root fillets are implemented. | Rounded crown and controlled root growth need section evidence against the requested dimensions. The current 2 mm recess defaults on, while the brief defaults it off. |
| Handle | Current owner-recorded V3 uses a 2 mm socket, 1.9 mm base, a 15 mm fin, and sideways orientation. | V2 through-hole and DuoLock two-clip retention require approved reference geometry and fit validation. |
| R21 | Tracked artwork fixtures include the teddy bear and typography sheets. | Approved 75 mm R21 artwork, source solids and slice/fit references were unavailable at intake. Acquire them before benchmarking cross-sections, orientation, nozzle planning or mechanical retention. |

Keep shipped presets in `packages/defaults` until the owner reconciles these inputs against the approved models. Record exported geometry checks, slicer results and physical fit/print trials individually. No result in this audit establishes support-free production on the requested assemblies.

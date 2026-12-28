# Roadmap

Each phase ships a working build, automated tests, measured results, and updated docs. A phase does not start until the previous phase's critical acceptance criteria pass.

| Phase | Name | Key deliverables | Gate evidence | Status |
|---|---|---|---|---|
| 0 | Research & architecture | Stack decision, data model, docs set, test infrastructure, risk register | Docs reviewed; tooling runs | done (2026-12-09) |
| 1 | CAD foundation | Shell UI, viewport, primitives, selection, transforms, numeric editing, workplanes, snapping, hierarchy, alignment, booleans, undo/redo, save/autosave, STL+STEP export | Unit + geometry tests, independent STL validation, Playwright e2e, FPS measurement | done (2026-12-09) |
| 2 | Image → contours | PNG/SVG import, background removal, vectorisation, smoothing, holes, feature-width analysis, intelligent thickening, repair | Contour fixtures with known geometry; before/after visual tests | done (2026-12-10) |
| 3 | Cookie cutter engine | Debossing/embossing stamps, taper, root fillet, backings, cutter, handle, recess + placement, cross-section view | FreeCAD (or independent) measurement of every default in GEOMETRY_SPECIFICATIONS | done (2026-12-10) |
| 4 | Typography | Font manager, Bút Lụa (licence permitting), shaping, Vietnamese, physical sizing, curved text, backing shapes, auto/manual fit | Typography fixture suite (§18.3) | done (2026-12-10) |
| 5 | Printers & filaments | Versioned Bambu printer + PLA/PETG catalogs, printer manager, plates, arrangement | Catalog checked against installed Bambu Studio profiles | done (2026-12-10) |
| 6 | Print optimisation | Semantic regions, strategies, height-range/part settings, mixed nozzle where supported | Slicer time/quality comparisons | done (2026-12-10); a minimal Bambu 3MF writer was built for the slicer comparisons, Phase 7 completes the export |
| 7 | Bambu 3MF export | Native project packaging, settings, modifiers, plates, compatibility report | Real Bambu Studio load + slice (CLI) for A1 0.2 and X2D configs | done (2026-12-10) |
| 8 | Advanced CAD | Sketches, constraints, fillet/chamfer, shell, sweep, loft, patterns, feature history | Geometry tests | done (2026-12-10); user variables and edge picking are later (REQUIREMENTS P8 limitations) |
| 9 | Rendering | Adaptive tessellation, photoreal path tracing, progressive render | Benchmarks | done (2026-12-10); progressive accumulation with shadows and ambient occlusion instead of full path tracing (I-31) |
| 10 | Hardening | Regression, browsers, memory, recovery, security, a11y, deployment | Release checklist | done (2026-12-10); Firefox not tested on this machine, licence question open (RELEASE_CHECKLIST) |

## Risk register

| Risk | Impact | Mitigation |
|---|---|---|
| OCCT WASM size (~10–20 MB) and startup time | Slow first load | Lazy-load in worker, cache via service worker, show progress; consider `occt-wasm` slimmer build |
| OCCT robustness on complex fillets/drafts (cursive text) | Phase 3/4 failures | Fallback strategies: Clipper2 2D offset stacks + Manifold, per-feature fillet suppression with warnings |
| Bambu 3MF format is partly undocumented and changes across Studio versions | Exports ignored or broken | Validate against real files from installed Studio; track supported versions; CLI slicing tests |
| Mixed-nozzle X2D unsupported today | Spec §15.4 not achievable as written | Documented fallback; re-check each Studio release |
| Bút Lụa licence may forbid redistribution | Cannot bundle | User-import flow + instructions |
| Supplied YouTube video may be inaccessible to automated tools | §15.5 cannot be analysed | Document; ask owner for key settings |
| No FreeCAD on dev machine yet | Independent validation weaker | Python trimesh checks now; FreeCAD install requested from owner |
| TypeScript 7 (native compiler) ecosystem changes | Tooling friction | Pin versions; fall back to TS 5.x/6.x if needed |

## Planned after 1.0

| Feature | Notes |
|---|---|
| Import of existing CAD files | Requested by the owner for a future release (2026-12-10). STEP as exact B-rep solids (editable with booleans and features); STL and 3MF as meshes (place and print, no exact editing). |
| Firefox testing | Needs a machine where Playwright's Firefox can start. |
| Physical print validation | Test prints on the Bambu Lab A1 and X2D, results recorded in TEST_RESULTS. |
| Real folds taken for roughness | Found 2026-12-27. The search for rough places (`packages/mesh/src/rough.ts`) also names real folds and strands with somewhat large triangles. Since the limit in `evenOut.ts` they keep their shape; the search should tell them apart, and what is really rough could be evened out point by point instead of getting new skin. |
| 3D generator (W-74) | Requested by the owner (2026-12-27). Pictures, dimensions and wishes in; an accurate coloured model out, whole and split ready to print, by free models (RunPod or this computer), AI with Blender, paid services, or all combined, with a receipt of what it cost. Plan and steps a to f in [MODEL_GENERATOR](design/MODEL_GENERATOR.md). Starts after the 3D Splitter's accuracy work. |
| 3D Splitter and look, after Aimia (W-75 to W-80) | Requested by the owner (2026-12-27 and 28). The bulge joint first, cut parts out of the way, a short clip for every tool, the dark theme, filament as a connector, grouping parts before the cut. Ideas only, nothing of Aimia's. Rows W-75 to W-81 in [WORKSPACE_REDESIGN](management/WORKSPACE_REDESIGN.md). |

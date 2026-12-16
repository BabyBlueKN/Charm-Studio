# Mesh-geometry technology for splitting imported triangle meshes in the browser

All sources accessed 2026-12-16. Method: documents, package metadata and source reading only. **Nothing was executed or benchmarked**; every timing below is somebody else's number.

Tags apply to the bullet or table row they end.
- **VERIFIED**: read in the primary source named (repo, package, header, official doc). It means "the source says/does this", not "I measured it".
- **INFERRED**: my conclusion from verified facts.
- **UNVERIFIED**: secondary source, search snippet, self-reported claim, or not checked.

Pinned revisions: Manifold v4.0.0 `2800e3b4` and master `7bcb966b`; CGAL v6.2.1 `28811b67`; libigl `fef4d6da`; geogram `a768d5a2`; manifold-rust `0ea2b7f5`; PrusaSlicer `a765244d`.

## 1. Recommendation

1. **Authoritative representation: Charm's own indexed mesh document.** Positions, per-corner UV/colour, and a stable source-triangle id per triangle. Never a library object, never OCCT B-rep. (INFERRED)
2. **Primary kernel: `manifold-3d`**, called directly, not through replicad's `MeshShape`. One kernel covers plane split, pins/sockets and curved cuts with *closed* cutters. (INFERRED)
   - Pin exactly. 4.0.0 is one week old; 3.5.5 is the conservative pin. The provenance notes in section 3 were read in v4 source; re-check them if pinning 3.5.5.
   - Gate inputs: topology, then self-intersection, then operation. A `NoError` status is not proof of correct geometry.
   - Set `runOriginalID` and `faceID = sourceTriangle + 1` explicitly.
3. **Repair / fallback for self-intersecting and non-manifold input: an exact arrangement with winding classification.** Prototype two, then choose:
   - `manifold-rust` robust engine (Apache-2.0): best API fit, but a young, essentially one-developer project, needs our own WASM wrapper, closed input only.
   - Geogram (BSD-3-Clause core): mature, official Emscripten target, needs our own build with the non-free third-party parts switched off.
4. **Analysis:** libigl MPL core (winding, geodesics, shape diameter), three-mesh-bvh (thickness, picking), PMP (regional remesh, to be prototyped), meshoptimizer (previews), CoACD or V-HACD (convex pieces).
5. **Last resort, user-confirmed, as a new object:** Alpha wrap or voxel remesh. Both discard triangle identity and UVs.
6. **Do not use:** MeshLib (licence), OCCT for dense meshes, three-bvh-csg as the authority.

## 2. Decision matrix

| Candidate | Version / date | Licence with AGPL-3.0-only | Browser route | Plane split + cap | Boolean | Dirty input | Attributes / source id | Role |
|---|---|---|---|---|---|---|---|---|
| Manifold | npm 4.0.0, 2026-12-09 | Apache-2.0, OK | official npm, 225 KB gzip | yes, volumetric | yes | rejects non-manifold; overlaps unreliable | per-vertex props; faceID/run ids | **Primary** |
| manifold-rust | 0.19.8, 2026-12-09 | Apache-2.0, OK | own wrapper; demo crate only | yes | yes, plus exact engine | closed soup accepted; open rejected | yes, has provenance tests | **Fallback prototype A** |
| Geogram | 1.10.2, 2026-11-25 | BSD-3 core OK; disable 3 bundled parts | official Emscripten target, own build | via Boolean | yes, exact | arrangement + intersection removal | attribute flag, original facet id | **Fallback prototype B** |
| CGAL | 6.2.1, 2026-09-04 | GPL-3.0-or-later / LGPL-3.0-or-later, combinable | no official WASM | clip with caps | corefinement | autorefine, repair, Alpha wrap | via visitors | Heavy option |
| libigl | 2.6.4, 2026-09-15 | MPL-2.0 core OK; `copyleft/` is GPL | own build | no capped API identified | only in copyleft/cgal | winding tools | manual | Analysis |
| MeshLib | npm 3.2.0-85, 2026-11-24 | **Non-commercial: incompatible** | official npm | not assessed | not assessed | not assessed | not assessed | **Exclude** |
| three-bvh-csg | 0.0.19, 2026-11-24 | MIT, OK | npm, pure JS | via Boolean | yes, output may not be manifold | needs manifold | uv/normal/colour | Preview only |
| VTK / vtk.js | vtk.js 38.2.20, 2026-12-14 | BSD-3-Clause, OK | npm | ClipClosedSurface | none in vtk.js | needs clean input | point data | Reference |
| PMP library | 3.0.0, 2023-08-24; repo active | MIT, OK | documented Emscripten build | no | no | hole filling | manual | Remeshing |
| geometry-central | 1.1.0, 2026-05-19 | MIT, OK | own build | no | no | limited | manual | Geodesics |
| VCGlib / MeshLab | 2025.07 | GPL text v3; a header says v2-or-later | own build | not assessed | not assessed | cleaning tools | not assessed | Skip |
| OpenVDB | 14.0.0, 2026-10-29 | Apache-2.0, OK | no official WASM | voxel only | voxel only | closed; self-intersection OK | lost | Last resort |
| OCCT | 8.0.2, 2026-11-22 | LGPL-2.1-only + exception, OK | already in Charm | B-rep only | B-rep only | no | no | **Not for dense meshes** |
| meshoptimizer | npm 1.3.0, 2026-09-25 | MIT, OK | official npm | no | no | n/a | keeps original vertices | **Previews** |
| three-mesh-bvh | 0.10.1, 2026-12-09 | MIT, OK | already in Charm | no | no | queries any soup | triangle index | **Queries** |
| CoACD | 1.0.14, 2026-08-28 | MIT, OK | own build | no | no | voxel pre-process | lost | Convex pieces |
| V-HACD | 4.1.0, 2022-10-24 | BSD-3-Clause, OK | own build; old `vhacd-js` | no | no | voxel based | lost | Convex pieces |

## 3. Manifold

Sources: https://github.com/elalish/manifold , https://github.com/elalish/manifold/releases/tag/v4.0.0 , https://www.npmjs.com/package/manifold-3d , https://github.com/elalish/manifold/blob/master/docs/migrating.md

### Package and memory
- npm `manifold-3d` 4.0.0 (2026-12-09); previous 3.5.5 (2026-11-13). Apache-2.0. Maintainers elalish and pca006132. 841,432 B unpacked; WASM 588 KB, 225,360 B gzip. 497 commits in the last year. VERIFIED
- Published WASM is serial (README) and manifold.js contains no `SharedArrayBuffer` reference. VERIFIED. So it needs no cross-origin isolation. INFERRED
- README says a parallel WASM build is "not recommended" because of possible memory corruption. A maintainer reported on 2026-07-11 that WASM64 + parallel passes all tests in Node with newer Emscripten, 2-4x faster; nothing is published. https://github.com/elalish/manifold/discussions/1772 VERIFIED
- wasm32, growable, maximum 4 GB (CMakeLists.txt 134-147). VERIFIED
- Objects need explicit `.delete()`. Wrapper leaks of temporaries (#1855) were closed 2026-09-26. https://github.com/elalish/manifold/issues/1855 VERIFIED
- CSP without `unsafe-eval` works since 3.5.4 (https://github.com/elalish/manifold/issues/1849). VERIFIED

### Input and guarantees
- Requires an oriented 2-manifold; otherwise `NotManifold` (JS constructor throws in v4). Booleans are lazy, so check `status()`. VERIFIED
- The import check is topological halfedge pairing only (src/impl.cpp). Edges with four triangles that happen to pair are accepted and split, by triangle order, not radial order (open issue https://github.com/elalish/manifold/issues/1193). VERIFIED
- `Merge()` welds vertices along open edges, with no guarantee of a manifold result. VERIFIED
- Output is always manifold, but geometry from overlapping input "cannot be relied upon". https://github.com/elalish/manifold/wiki/Manifold-Library#overlaps VERIFIED
- Removing a mesh's own overlaps is still open: https://github.com/elalish/manifold/issues/289 . The JS API exposes no self-intersection test; `windingNumber(points)` values other than 0/1 reveal overlaps at sampled points only. VERIFIED
- A union silently lost 8% of volume with `NoError` (https://github.com/elalish/manifold/issues/1888 ; a residual case was reported 2026-11-06). Compare volumes after every operation. VERIFIED
- Indices are `int`, so about 2^31 halfedges is the hard limit; memory will bind first. INFERRED

### Plane split and precision
- `splitByPlane`, `trimByPlane`, `split(cutter)`. The plane split is a Boolean with a half-space solid (src/manifold.cpp 67-78, 1096-1151). VERIFIED
- A hollow model therefore gets annular caps, provided the inner shell is present and oppositely oriented. INFERRED; the benchmark should confirm it.
- Internals are double. `Mesh` is Float32 (relative precision about 1.2e-7), `Mesh64` about 1e-12. v4 replaces `tolerance` with `withPrecision/getPrecision`. Use `Mesh64`. VERIFIED

### Attributes and the v4 provenance trap
- Any number of per-vertex float channels, interpolated linearly; `mergeFromVert/mergeToVert` keeps UV seams. VERIFIED
- **Trap:** by default inputs *and* built shapes have originalID 0 and faceID -1, and export writes `max(faceID, 0)` (src/impl.h ~632; src/boolean_result.cpp 467-503). Cap triangles then look like source triangle 0. No error is raised. VERIFIED (source reading)
- Fix: ids from `Manifold.reserveIDs()` in `runOriginalID`, and `faceID = sourceTriangle + 1`. Unique faceIDs also stop coplanar merging, so triangle counts stay higher. INFERRED from the same code.

### replicad interaction
- replicad 1.2.2 (MIT, 2026-12-09) ships `MeshShape`, `importSTLAsMesh` and `shape.meshShape()` over manifold-3d, developed against `^3.0.1` with no peer dependency listed. https://www.npmjs.com/package/replicad VERIFIED
- It exposes no plane split and drops provenance. It calls `calculateNormals(0, .1)`, whose second argument changes meaning in v4 (all edges become sharp). Use separate instances if Charm adopts v4. VERIFIED for the call and migration note; INFERRED for the effect.
- Charm's own docs record "Manifold dropped" (charm-main/docs/memory/DECISIONS.md:44, 2026-12-09) while ARCHITECTURE.md:20 lists it for mesh Booleans. That conflict needs a decision. VERIFIED

## 4. manifold-rust

Source: https://github.com/larsbrubaker/manifold-rust (0.19.8, Apache-2.0)

- Port of Manifold 3.5.4 plus a second engine using exact rational arithmetic: arrangement, cell complex, winding numbers (src/robust/mod.rs; formulation of Zhou et al. 2016). VERIFIED
- `rebuild_solid(rule)` accepts self-intersections, T-junctions, duplicate sheets, edges with more than two faces, and interior walls. It re-triangulates and re-interpolates properties. `repair_orientation()` only flips triangles. VERIFIED (doc comments)
- **Holes are not accepted:** open or non-orientable input gives `NotClosed`. Fill holes first. VERIFIED
- Provenance through the robust engine has dedicated tests for 32- and 64-bit paths. I read them; I did not run them. VERIFIED
- Open limits (PORTING_PLAN.md): an 889k-triangle heavily self-intersecting mesh exceeds 570 s; memory release can take 8-44 s; cancellation can overshoot by ~100 s; an errored operand can be treated as empty, so a union returns the other operand with no error. VERIFIED
- README figures (no `NotClosed` failures on Thingi10K; 2M-triangle difference in 2.57 s) are the author's own. UNVERIFIED
- Created 2026-03-29, 351 commits, essentially one developer. The Manifold author welcomed it and invited a README listing (https://github.com/elalish/manifold/discussions/1816). No npm package; `demo/wasm` is marked `publish = false`. VERIFIED

## 5. Geogram

Source: https://github.com/BrunoLevy/geogram (1.10.2, 2026-11-25)

- BSD-3-Clause core. Three bundled parts must be off: Triangle (restricted), HLBFGS (non-commercial wording), TetGen (AGPL-3.0). CMake defaults are **ON**: set `GEOGRAM_WITH_TRIANGLE`, `_HLBFGS`, `_TETGEN` (and `_LUA`, `_GRAPHICS`) to OFF. VERIFIED
- Official Emscripten platform with CI and browser demos; no pthread flags; 256 MB default memory, so a custom build must raise it. VERIFIED
- `MeshSurfaceIntersection`: exact arrangement, radial sort, classification, `remove_internal_shells`, attribute interpolation. `mesh_remove_intersections` and hole filling also exist. VERIFIED
- Boolean docs still ask for two closed meshes without intersections. VERIFIED
- Snap rounding is not implemented (https://github.com/BrunoLevy/geogram/issues/233), so rounding to double can reintroduce intersections. VERIFIED for the issue; INFERRED for the effect.
- TypeScript bindings announced for 1.10.1 live in https://github.com/rosetta-bindings/geogram-rosetta : no licence file, not on npm. Do not use as is. VERIFIED
- Existing npm route: `@itk-wasm/mesh-filters` 1.7.0 (Apache-2.0, 2025-02-24) wraps a geogram fork with `repair`, `smoothRemesh`, `sliceMesh`. No documented attribute preservation. Handy for a quick repair trial. https://www.npmjs.com/package/@itk-wasm/mesh-filters VERIFIED

## 6. CGAL

Source: https://github.com/CGAL/cgal/tree/v6.2.1 ; manual https://doc.cgal.org/latest/

- GPL-3.0-or-later: Polygon_mesh_processing and its 6.2 splits (Boolean_operations, Mesh_repair, Remeshing), Alpha_wrap_3, Surface_mesh, Surface_mesh_segmentation, Surface_mesh_shortest_path, Heat_method_3, AABB_tree, Nef_3, Convex_decomposition_3. LGPL-3.0-or-later: BGL, Kernel_23, Filtered_kernel, Property_map, Subdivision_method_3. (per-package license.txt) VERIFIED
- Corefinement needs manifold, non-self-intersecting inputs that bound a volume. With an inexact-construction kernel the topology is right but rounding can create self-intersections. VERIFIED
- `clip(..., clip_volume=true)` caps. The plane version's `allow_self_intersections` forces `clip_volume=false`, i.e. no cap. `split(tm, splitter)` does not require the splitter to be closed, but leaves both sides uncapped (clip.h 795-815, 964-972, 1250-1262). VERIFIED
- `autorefine_triangle_soup()` has no input restriction. On Thingi10K: 3870 self-intersecting inputs, 529 after naive rounding, 0 with iterative snap rounding (manual). VERIFIED
- Segmentation is shape diameter function + soft clustering + graph cut, the only complete version of the requested pipeline I found. VERIFIED for the feature; "only" is INFERRED.
- No official WASM. A build needs `CGAL_ALWAYS_ROUND_TO_NEAREST` and `CGAL_DISABLE_GMP` (https://github.com/CGAL/cgal/issues/9062). WASM has no rounding modes; emulation cost 178-228 s against 69 s in one report (https://github.com/CGAL/cgal/issues/9380). VERIFIED
- npm `@matthewjacobson/str8` 0.5.0 shows CGAL can ship as WASM, but it labels itself MIT while embedding GPL code. VERIFIED

## 7. Other candidates

- **MeshLib** (https://github.com/MeshInspector/MeshLib/blob/master/LICENSE): use "solely for non-commercial, evaluation or educational purposes". The repo text was loosened on 2026-12-08 (`85ff0e88`) for redistribution of source and docs, still non-commercial; npm 3.2.0-85 carries the older text. VERIFIED. Incompatible with AGPL-3.0-only. INFERRED. `@alpinebuster/meshsdk`, labelled Apache-2.0, looks like a repack: avoid. UNVERIFIED
- **libigl** (https://github.com/libigl/libigl): core MPL-2.0, `include/igl/copyleft/` GPL. Core has fast and exact winding numbers, heat and exact geodesics, `shape_diameter_function`, decimation, hole fill, `predicates/find_self_intersections`. No official WASM package. VERIFIED
- **PMP** (https://github.com/pmp-library/pmp-library): headers for decimation, remeshing, hole filling, geodesics, fairing, smoothing; `docs/emscripten.md` documents browser builds. VERIFIED. Whether remeshing can be confined to a selection: UNVERIFIED.
- **geometry-central** (https://github.com/nmwsharp/geometry-central): heat, signed heat and vector heat methods, exact geodesics, flip geodesics, remeshing. `flip_geodesics.h` is the best lead for editable surface paths. Header list VERIFIED; fit INFERRED.
- **three-bvh-csg** (https://github.com/gkjohnson/three-bvh-csg): brushes must be two-manifold; README says results may not be, and points to Manifold. VERIFIED
- **VTK `vtkClipClosedSurface`** (https://github.com/Kitware/VTK/blob/master/Filters/General/vtkClipClosedSurface.h): input must be closed, manifold, non-self-intersecting; warns of rare non-watertight output. vtk.js has a port. VERIFIED
- **trimesh** 5.2.5 (MIT, Python): `slice_mesh_plane(cap=True)` triangulates cap polygons; not combinable with `face_index`. https://github.com/mikedh/trimesh/blob/main/trimesh/intersections.py VERIFIED
- **Blender** (GPL-2.0-or-later in the files read): offers three solvers, mesh arrangement, float, and Manifold, i.e. the same fast + exact pairing recommended here. https://projects.blender.org/blender/blender/src/branch/main/source/blender/geometry/GEO_mesh_boolean.hh VERIFIED
- **meshoptimizer** (https://github.com/zeux/meshoptimizer): returns indices into the original vertices, so UVs and colours survive; border lock, vertex lock and sparse flags. VERIFIED. No manifold guarantee. INFERRED
- **OpenVDB**: signed conversion needs a closed surface but tolerates self-intersections (`MeshToVolume.h`). npm `openvdb` is an unrelated file reader. VERIFIED
- **Rust:** boolmesh 0.2.3 (MPL-2.0) needs clean manifold input; csgrs 0.20.1 (MIT) is BSP-based; parry3d 0.31.1 (Apache-2.0) has `vhacd`, `mesh_intersection` and `split_trimesh` sources. Presence VERIFIED; quality UNVERIFIED.
- **Cherchi et al. Booleans** (MIT): requires manifold, watertight, intersection-free input; authors state they cannot support users. https://github.com/gcherchi/InteractiveAndRobustMeshBooleans VERIFIED
- **MeshFix**: GPL-3.0-or-later or commercial, though its README also says no commercial use without a contract. **ManifoldPlus**: "non-commercial use only", exclude. **mcut**: LGPL v3 or commercial. VERIFIED (READMEs)
- **fTetWild** (MPL-2.0; needs GMP) and **TetWild** (GPL-3.0): README mentions a model needing over 32 GB. Not a browser option. VERIFIED / INFERRED
- **Cap triangulators:** artem-ogre/CDT 2.1.0 (MPL-2.0, robust predicates) is the best fit if we write our own capper. earcut 3.2.5 (ISC) does not guarantee correctness; poly2tri rejects repeated points and touching holes. `triangle-wasm` wraps the restricted Triangle code. VERIFIED; ranking INFERRED.
- **CoACD** (MIT) voxel-preprocesses non-manifold input; `@autarkis/chitin-lite` 0.1.2 is a tiny WASM wrapper project. `vhacd-js` 0.0.1 dates from 2022. VERIFIED
- **xatlas** (MIT): only needed for new UVs. **Instant Meshes** (BSD-style): last commit 2019. **Open3D** 0.20.0 (MIT): no Emscripten references found. VERIFIED
- **OpenMesh**: 12.0-RC1 tag merged 2026-03-04; licence and WASM not checked. UNVERIFIED

## 8. Licence compatibility with AGPL-3.0-only

Engineering reading, not legal advice. Sources: https://www.gnu.org/licenses/license-list.html , https://www.gnu.org/licenses/gpl-faq.html (#AllCompatibility, #AGPLGPL). The matrix notes say statements about GPLv3 hold for AGPLv3 too.

| Dependency licence | Usable? | Note |
|---|---|---|
| MIT, BSD-2/3, ISC | Yes | keep notices (ISC: INFERRED, not looked up) |
| Apache-2.0 | Yes | compatible with v3, not v2; keep NOTICE |
| MPL-2.0 | Yes | unless marked "Incompatible With Secondary Licenses"; MPL files stay MPL |
| LGPL-2.1-only, LGPL-3.0 | Yes | linking allowed |
| GPL-3.0-or-later | Yes | section 13 of each licence permits combining; the GPL part stays GPL |
| GPL-2.0-only | **No** | GPL-2.0-or-later is fine via v3 |
| Non-commercial / evaluation | **No** | a further restriction |

VERIFIED (FSF pages) except as noted. Corresponding source for each WASM binary, including build scripts and flags, must be offered. INFERRED

## 9. Is mesh to OCCT B-rep practical?

**No for this use.** Plausible only for small or decimated parts. (INFERRED from the following)

- `StlAPI_Reader.hxx` (V8_0_2): one face per triangle, "very inefficient, especially for large files"; it recommends `Poly_Triangulation`. https://github.com/Open-Cascade-SAS/OCCT VERIFIED
- `BRepBuilderAPI_MakeShapeOnMesh` shares edges by construction, avoiding sewing, but still makes one face per facet, with no merge and no history. VERIFIED
- Forum, 2018: a ~4 MB STL took about 13 hours, mostly sewing; the reply says sewing is not designed for such input. https://occt3d.com/dev/content/conversion-stl-step-slow/index.html VERIFIED as a report. About 80k triangles if binary. INFERRED
- Forum, 2018: OCCT Booleans are for B-rep geometry, "not with triangulation data". https://occt3d.com/dev/content/boolean-operation-between-2-shapes-created-stl/index.html VERIFIED
- Autodesk's support article gives a limit of roughly 10,000 mesh elements for mesh-to-BRep in Fusion; users report failures below it. https://autodesk.com/support/technical/article/How-to-insert-a-mesh-body-into-Fusion-360 UNVERIFIED (search summary; the page returned 403)
- FreeCAD is reported fine up to about 100,000 faces. https://hackaday.com/2026/01/22/stl-editing-with-freecad UNVERIFIED (snippet, anecdotal)
- No published memory-per-face figure found.

## 10. Documented approaches

### (a) Capping a plane cut through a hollow shell
1. **Volumetric Boolean with a half-space** (Manifold, CGAL `clip_volume`): caps follow from inside/outside. Needs clean input. Recommended.
2. **Section loops + 2D triangulation with holes** (PrusaSlicer, trimesh, VTK). PrusaSlicer `cut_mesh` makes positive loops contours and assigns each negative loop to the smallest containing contour; a hole with no contour is ignored, and the code for intersecting loops is disabled (`#if 0`). It also carries source-facet ids. AGPL-3.0, so a legally usable reference. https://github.com/prusa3d/PrusaSlicer/blob/a765244dc9b12d8c2c9927596cf2a393bf67ff04/src/libslic3r/src/libslic3r/TriangleMeshSlicer.cpp VERIFIED
   - Failure modes: wrongly oriented inner shell gives a filled cavity; open or crossing loops give missing or wrong caps. INFERRED
3. **Localised cut:** intersect with a bounded closed cutter instead of a half-space, so only the selected region separates. Only pieces that become disconnected are separate parts; `decompose()` finds them. INFERRED

### (b) Cutting with an open curved surface
| Method | Pros | Error / risk |
|---|---|---|
| Closed cutter: extend the surface past the model and close it on one side | exact mating faces, no lost material, works in Manifold `split` | extension must not fold or self-intersect |
| Thin slab: thicken and subtract | simple; gives clearance | removes a kerf equal to the thickness; offsets self-intersect where curvature radius is below the offset |
| Corefine / `split` with open surface (CGAL) | no closing needed | leaves open borders, caps must be built from the splitter patch; needs clean inputs |

CGAL row VERIFIED (clip.h); the rest INFERRED. Prefer the closed cutter; use a slab only when clearance is wanted.

### (c) Repairing non-manifold AI meshes
| Method | Keeps detail / UV / ids | Error introduced |
|---|---|---|
| Weld, remove duplicates, orient, fill small holes | yes outside the edit | invented patch surface; wrong weld at too large a tolerance |
| Exact arrangement + winding (manifold-rust, geogram, CGAL autorefine) | yes, re-triangulated | interior walls vanish; result depends on winding rule; rounding error |
| Winding-number inside/outside | classification only | approximate near large holes; needs a surface extraction step that resamples |
| Alpha wrap (CGAL) | no | outward offset; cavities narrower than alpha closed; **hollow interiors filled** |
| Voxel remesh (OpenVDB) | no | features near or below voxel size lost; sharp edges rounded |

- Alpha wrap guarantees a watertight, intersection-free 2-manifold enclosing the input, and prevents inner structures. https://doc.cgal.org/latest/Alpha_wrap_3/index.html VERIFIED
- One small-project benchmark on 400 meshes: wrap (alpha = diagonal/100, offset = diagonal/1000) valid on 400/400, median Hausdorff 0.99% of the diagonal, volume IoU 0.925; a resolution-128 solidify valid on 349/400, 0.46%, 0.997. On a 100 mm figurine 0.99% is about 1 mm. https://github.com/HarmenGrosseDeters/geometry3Sharp/pull/45 UNVERIFIED (self-reported)
- Fast winding numbers (Barill et al. 2018) are robust to holes and self-intersections but approximate. https://dgp.toronto.edu/projects/fast-winding-numbers UNVERIFIED (search summary, paper not read)
- Other table cells are INFERRED. No peer-reviewed head-to-head on AI-generated figurines was found.

Order: local cleanup, then exact rebuild, then user-approved wrap or voxel. Show volume change and deviation each time.

## 11. Browser limits

- **wasm32:** 4 GB maximum; V8 caps memory64 at 16 GB (V8 `wasm-limits.h`). VERIFIED
- **Memory64:** Chrome 133, Firefox 134; Safari not in stable. https://raw.githubusercontent.com/WebAssembly/website/main/features.json VERIFIED. 10% to over 100% slower. https://spidermonkey.dev/blog/2025/01/15/is-memory64-actually-worth-using.html VERIFIED
- **ArrayBuffer ceilings in engine source:** V8 about 32 GB, WebKit 16 GB (64-bit), Firefox 16 GB. VERIFIED. Real device memory binds much earlier. INFERRED
- **WASM heap does not shrink.** A Manifold maintainer says it can only grow (https://github.com/elalish/manifold/discussions/256). UNVERIFIED (search summary). Run heavy jobs in a disposable worker. INFERRED
- **WebGL:** I found no documented maximum buffer size. MDN says VRAM cannot be queried and advises handling context loss. https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices VERIFIED
- **Arithmetic:** 3M unindexed triangles with Float32 position, normal and UV is 3M x 3 x 32 B = 288 MB per copy. Worker, WASM and GPU copies multiply it. Transfer buffers, index geometry, render a simplified preview. INFERRED

### SharedArrayBuffer
- Needs `Cross-Origin-Opener-Policy: same-origin` plus `Cross-Origin-Embedder-Policy: require-corp` (or `credentialless`). https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated VERIFIED
- Effects: cross-origin popups lose their opener link (can break sign-in popups); cross-origin resources need CORP or CORS; embedded frames need COEP. VERIFIED; the sign-in example is INFERRED.
- Safari lacks `credentialless`; Document-Isolation-Policy is Chrome 137+ only. https://github.com/mdn/browser-compat-data VERIFIED
- The recommended stack does not need it. Treat threads as an optional later speed-up. INFERRED

## 12. Operation to technology map (INFERRED)

| Operation | First choice | Alternative |
|---|---|---|
| Plane cut, hollow cap, localised cut | Manifold | own capper after PrusaSlicer + CDT |
| Curved cut | Manifold `split`, closed cutter | CGAL corefinement |
| Pins / sockets | Manifold | robust engine |
| Self-intersection test | manifold-rust or libigl predicates | geogram |
| Repair | own cleanup + exact rebuild | geogram; Alpha wrap last |
| Surface paths | geometry-central flip geodesics | libigl, CGAL |
| Segmentation | libigl shape diameter + own graph cut | CGAL complete pipeline |
| Wall thickness | three-mesh-bvh ray / sphere queries | libigl shape diameter |
| Regional remesh | PMP | CGAL Remeshing |
| Preview simplification | meshoptimizer | Manifold `simplify` |
| Convex decomposition | CoACD | V-HACD, parry |

## 13. Not verified, and next checks

1. No performance, peak memory or maximum triangle count for any library in a browser. Covered by the manifold-3d benchmark for that library only.
2. manifold-rust README claims; behaviour on real AI figurines; size and speed of a WASM build.
3. Geogram build with non-free parts off, including whether repair and hole filling still work fully.
4. Hollow-cap behaviour in Manifold (from source, not run). Test: nested shells, inner shell reversed, inner shell touching outer.
5. The provenance trap (from source, not run). Test: cut a cube with default ids and inspect cap `faceID`.
6. Autodesk page (403), FreeCAD wiki (blocked), Barill paper (not read), OpenMesh licence, PMP regional remeshing, CoACD WASM quality.
7. "Not found" statements rest partly on GitHub code search, which sometimes returned nothing; treat them as weak evidence.
8. Pre-existing `ref/snapsplit-src` was not examined.

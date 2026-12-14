# Layerling source investigation and Charm Studio integration strategy

Status: **[P] proposal for owner review** — 2026-12-14, Claude (lead). No production code changed. Owner confirmed personal, non-commercial use (§7); the licence choice for the public repo and the engine (§6) still need sign-off.
Investigated: `github.com/henmedia/layerling` at commit **`a40a9aec29bcc26da545de0280f787ecfec9fa07`** (2026-12-14, package version 1.202.0). Upstream paths below are relative to `apps/web/src/` at that commit.
Charm Studio baseline: branch `claude/compassionate-fermat-ugoogk` @ `e7c5b78` (schema 13).

**Clean-room rule for everyone who reads this:** Layerling is AGPL-3.0-only. This document describes *what* it does and *why*, in our own words, so that we can design our own implementation. It contains no upstream code. Codex tasks built from it must not open, copy, port or translate Layerling source or tests (§7).

---

## 1. Layerling architecture map

### 1.1 Verified dependencies (package-lock at the pinned commit)

| Package | Version | Licence | Actual role in Layerling (verified from imports) |
|---|---|---|---|
| three | 0.184.0 | MIT | Viewport, all transform maths (`THREE.Matrix4/Quaternion` used inside geometry code, not only rendering) |
| manifold-3d | 3.5.5 | Apache-2.0 | **Main modelling kernel.** Group booleans, split (`splitByPlane`/`trimByPlane`), connectors, export union, print checks. Imported by ~40 lib files |
| three-bvh-csg | 0.0.19 | MIT | Narrow use, one file (`lib/editorBooleans.ts`): hole cutting for certain imported/grouped meshes and a "rescue" path for coplanar cuts |
| brepjs | 20.32.2 | Apache-2.0 | Typed B-rep API over OCCT. Used only by STEP export/import (`lib/stepExport.ts`, `lib/stepImport.ts`, `lib/stepAssemblyImport.ts`), mesh accuracy (`lib/editorMeshCore.ts`) and two workers |
| occt-wasm | 5.27.0 | (MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0 | OpenCascade in WASM, lazily loaded (22 MB) by `lib/brepKernel.ts`; used raw in `workers/cadModifier.worker.ts` (fillet/chamfer, shell, offset, delete-face, lid, thread/gear/spring solids) and `workers/sketchCad.worker.ts` |
| three-mesh-bvh | 0.10.1 | MIT | Picking/raycast acceleration |
| next / react | 15.5.29 / 19.2.6 | MIT | App shell (static export possible) |
| opentype.js, meshoptimizer, fflate, qrcode-generator | — | MIT | Fonts, mesh simplify, `.lyl` zip, QR shapes |

Conclusion: Layerling is a **mesh-first** application. Parametric shape records are turned into triangle meshes; Manifold does the modelling; OCCT is an *optional exactness layer* used for STEP and for edge treatments, whose result is cached back as B-rep (`cadBrep`) plus mesh.

### 1.2 Source map

| Concern | Files (at pinned commit) | Notes |
|---|---|---|
| Object model | `types/layerling.ts` (`ShapeKind` ≈ 60 kinds; `WorkplaneShape` = one flat type of ~1,100 lines of optional fields, lines 1457–2602) | One record type for every kind; Y-up, `x/z` = footprint centre, `elevation` = bottom |
| Shapes / catalog | `lib/shapeCatalog.ts` (2,571 lines: toolbar assets, defaults, `makeShapeFromAsset`, labels), `lib/shapeDefaults.ts`, `lib/workplaneShapes.ts` (`canonicalizeShape`), one `lib/<kind>Geometry.ts` per family (gear, thread, hinge, gridfinity, …), `lib/*Solid.ts` for OCCT variants | Not a registry: a union + switch statements spread across mesh builder, Manifold builder, STEP builder, inspector |
| Mesh generation | `lib/editorMeshCore.ts` (`transformMesh`, per-kind mesh switch) | Mirror/turn/deform applied here |
| Transform | `lib/geometryRotation.ts`, `lib/editorBooleans.ts` (`quaternionForShape`, `rotationFromQuaternion`) | Euler XYZ in degrees + mirror flags |
| Booleans | `lib/editorBooleans.ts` (5,038 lines: `shapeToManifoldSolid`, grouping, intersection, hull, split, export union), `lib/manifoldHandle.ts` | Manifold primary; three-bvh-csg fallback |
| Mirror | `lib/mirrorPivot.ts` (119 lines); UI state + action in `components/LayerlingEditor.tsx` (~L3844, ~L9684–9760); sketch mirror `lib/sketchMirror.ts` | §2 |
| Split | `lib/editorBooleans.ts` (`splitShapeHalves` L1003, `splitShapeByPlane` L1041, multi-plane/grid L1774–2011), `lib/manifoldSplit.ts` (1,380), `lib/modelSplit.ts` (plane model, preview, `splitShapeFromWorldPositions`), `lib/splitConnectors.ts`, `lib/splitFit.ts`, `lib/splitCutLine.ts`, `components/workplane/SplitPanel.tsx` | §3 |
| Sketch / extrusion | `lib/sketch*.ts` (~60 files), `lib/editorSketchCad.ts`, `lib/cadProfileExtrusion.ts`, `lib/cadProfileSolid.ts`, `lib/cadSketchRevolve/Loft/Sweep.ts`, `workers/sketchCad.worker.ts` | Mesh extrusion for display; OCCT profile solid for exactness |
| Fillet / chamfer | `lib/cadChamfillet.ts`, `lib/cadConcaveFillet.ts`, `workers/cadModifier.worker.ts` | OCCT; result stored as `cadBrep` + mesh |
| Validation | `lib/printCheck.ts`, `lib/printCheckOverhangs.ts`, `lib/clearanceCheck.ts`, `lib/layerCheck.ts`, `lib/meshHoleFill.ts`, `lib/meshSplinters.ts` | Mesh-based (Manifold status, overhang angles, thin walls) |
| Solid→mesh | OCCT tessellation in the CAD worker (`lib/cadMeshAccuracy.ts`, `lib/cadMeshExact.ts`) | |
| STEP export | `lib/stepExport.ts` (1,021) | Rebuilds analytic primitives in OCCT, re-uses `cadBrep`, re-imports stored STEP. **Mesh-only bodies are skipped** (or optionally "made exact" from facets) |
| STL / 3MF export | `lib/stlExport.ts`, `lib/exportUnion.ts`, `lib/threemfExport.ts`, `lib/meshCoordinates.ts` (`layerlingToZUp`) | Y-up → Z-up on write |
| Undo/redo | `lib/editorHistory.ts`, `lib/historyRestore.ts`, `lib/historyTrim.ts` | Whole-scene snapshots (`shapes[]`) with resource de-duplication, branching history |
| Project files | `lib/lylProject.ts` (3,731), `docs/LYL_PROJECT_FORMAT.md` | `.lyl` = ZIP: `project.json` + `assets/{source,derived-mesh,brep,display-edges,image}` with SHA-256 |
| Workers | `workers/geometry.worker.ts` (Manifold ops off-thread, via `lib/geometryWorker.ts`), `cadModifier`, `sketchCad`, `designContent`, `surfaceTexture`, `vaseBody`, `makeExactOffer` | |
| Editor | `components/LayerlingEditor.tsx` (29,470 lines), `components/WorkplaneViewport.tsx` (12,701) | Monolithic UI state; not a model to copy |
| Tests | `tests/unit` (~1,400 files), incl. `mirrorPivot`, `mirroredConeUnion`, `ag9ThreemfMirror`, `modelSplit`, `splitPieces`, `splitLip`, `splitDovetail`, `splitFit*`, `splitConnectors`, `stepExport`, `stlExport`, `editorHistory`, `lylProject*`, `printCheck*`, `shapeCatalog` | Behavioural reference only (AGPL; do not copy) |

## 2. Mirror — exact analysis

**Flow.** Toolbar toggles mirror mode → user hovers an axis (preview computed with the same function on every render) → click commits. `mirroredShapesForSelection` (`lib/mirrorPivot.ts`) computes a pivot coordinate (centre of selection bounds, or the "natural centre" of an anchor/locked part in a multi-selection) and, for each selected unlocked shape, returns a patch: position reflected `2·pivot − c`, rotation recomputed as `R' = S·R·S` (S = axis reflection), and the per-shape flag `mirrorX|Y|Z` toggled. The patched list is committed as one history snapshot.

**Geometry.** No mesh is mirrored at commit time. The flag is honoured everywhere geometry is built: mesh (`transformMesh`: scale −1 about local centre *before* rotation, and triangle winding reversed when an odd number of flags is set), Manifold primitives (`primitiveTransformMatrix`: reflection in the matrix; Manifold handles orientation), viewport (`object.scale.set(±1…)`, Three handles front faces), STEP (`brep.mirror` with plane normal per flag before rotation), groups (`restoreGroupedChildren` composes group and child flags).

**Limitations.** World X/Y/Z only, through a bounds centre or anchor centre; no arbitrary plane, no local-axis mirror, no "mirror copy" in the same action (duplicate first), reference images excluded. Tests: `mirrorPivot.test.ts`, `mirroredConeUnion.test.ts` (regression: asymmetric cone came out upside down when mirror and rotation order differed), `ag9ThreemfMirror.test.ts`.

**Lesson for us.** Keep mirror as part of the transform (reflection, not baked geometry); apply it in exactly one order everywhere; reverse winding only in hand-built meshes. Charm Studio **already does this** (`Transform.mirror`, `matrixToTransform` decomposes any det<0 matrix, OCCT `mirror` in `occt/evaluator.ts` L95–104, `commands.mirror` in `packages/document/src/commands.ts` L738).

## 3. Split — exact analysis

**Flow.** `SplitPanel.tsx` edits a `ModelSplitPlane` (axis, two tilt angles, position, count of planes, connectors, "split to fit bed") → viewport draws the plane rectangle (`splitPlanePreview`) → apply calls `splitShapesByPlaneOffThread` (geometry worker) → `splitShapeByPlane` → result shapes replace the source in one history snapshot.

**Geometry.** `splitShapeHalves`: build the body as a Manifold solid (`shapeToManifoldSolid`, which can auto-close holes), union its own overlapping components, `splitByPlaneClearOfFaces` (Manifold `splitByPlane`; if the plane lies on an existing face it cuts twice slightly offset to avoid zero-thickness slivers), drop slivers, check both halves non-empty. Manifold closes the cut faces, so halves are watertight. Optional connectors (dowel holes + loose dowels, pegs, dovetails, lips, magnet pockets) are planned on the section rings and booleaned in. Multi-plane and grid splits repeat the operation.

**Result model — the important finding.** Each half becomes a new shape of **`kind: "mesh"`** holding raw world triangles re-centred (`splitShapeFromWorldPositions` in `lib/modelSplit.ts`). All parameters, sketch history and B-rep are lost. `stepExport.ts` then skips such a body ("imported mesh has no B-Rep source") unless the user runs "Make exact" (fit faces back from facets).

**Strengths to emulate.** Off-thread; true solids, not clipping; sliver handling; connector library for FDM assembly; split-to-fit-bed.
**Weaknesses to avoid.** Destroys parametric editability and exact geometry; STEP fidelity lost after the first split; precision bounded by tessellation.

## 4. Shape system analysis

Layerling's "registry" is a 60-member string union, a single wide record type, and per-kind `switch`/`if` chains in at least five places (catalog defaults, mesh builder, Manifold primitive builder, STEP builder, inspector). Adding a shape touches all of them; the compiler does not force completeness. Families with real engineering content (involute gears, threads, hinges, snap fits, Gridfinity, Skådis) live in separate geometry modules, which is the useful part of the design: **each generator is a pure function of its parameters.**

Charm Studio already has the better foundation: `PrimitiveDef` (`packages/document/src/primitives.ts`) with typed `ParamDef` (unit, min, max, step), `size`, `resize`, `validate`, analytic `volume`, defaults from `packages/defaults`; plus kernel builders in `packages/kernel/src/occt/primitives.ts`. It has 10 primitive kinds plus dedicated node kinds for profile, stamp, cutter, handle, text, sketch, loft, sweep.

## 5. Charm Studio compatibility matrix

| Aspect | Layerling | Charm Studio today | Keep / change |
|---|---|---|---|
| Source of truth | Shape params → mesh; Manifold solids; B-rep optional | Params → **exact OCCT B-rep** (AGENTS rule 1) | **Keep.** Stronger for STEP, dimensions, FDM accuracy |
| Up axis / origin | Y-up; `x,z` centre, `elevation` bottom; converts to Z-up at export | **Z-up, mm**; local origin bottom-centre | Keep. No conversion needed |
| Transform | Euler XYZ deg + mirror flags; mirror before rotation | `{position, rotation (XYZ intrinsic deg), mirror[3]}`; mirror before rotation | **Identical semantics.** Keep |
| Object model | One flat record, 60 kinds | Discriminated `SceneNode` union (10 kinds) + `features[]` | Keep; add generator node (§8.3) |
| Booleans | Manifold (+ bvh-csg) mesh | OCCT exact group union/intersect, holes subtract | Keep |
| Mirror | Flags, world axes | Flags, world axes, OCCT exact | Keep; add plane/local/copy (§8.1) |
| Split | Manifold → mesh body | **None** | Add as exact, non-destructive feature (§8.2) |
| Fillet/chamfer/shell/pattern | OCCT worker, baked to `cadBrep` | OCCT features, parametric, suppressible | Keep |
| Sketch | Large custom sketcher, OCCT profile | Constraint solver (`packages/sketch`), OCCT extrude/revolve/loft/sweep | Keep |
| Undo/redo | Scene snapshots | Immer patches per transaction | Keep |
| Project file | `.lyl` ZIP with hashed assets | `.wcad` JSON, versioned migrations | Keep; ZIP later if assets grow |
| STEP | Rebuild per shape; mesh bodies skipped | `exportSTEP` of exact solids (AP214, names, colours) | Keep |
| STL | Display/union mesh, Y→Z | Fine tessellation of B-rep (≤ 0.005 mm), worker | Keep |
| Validation | In-app mesh print check (overhang, thin walls, clearance) | Offline Python/FreeCAD/Bambu (`npm run validate`); OCCT volume/props | **Gap:** add in-app manufacturing validation (§9 CX-L5) |
| Rendering | Three.js | Three.js, render-on-demand, BVH picking | Keep |
| Monolith risk | 29k-line editor component | Packages with lint-enforced boundaries | Keep boundaries |

**Minimum architectural changes for general-purpose CAD:** (1) a shape-generator registry with a kernel-side builder table and a `generator` node kind (schema 14 + migration); (2) a `planeCut` feature kind plus a split command; (3) mirror generalised to arbitrary planes using the existing transform; (4) an in-app validation service in the kernel worker. No rewrite is justified: every Layerling capability we want maps onto an existing Charm Studio extension point, and Layerling's own core design (mesh-first) is the thing our hard rule 1 rejects.

## 6. Geometry engine recommendation

| Option | Correctness | Perf | Browser | Licence | STEP | Verdict |
|---|---|---|---|---|---|---|
| A. Keep OCCT/replicad only | Exact | Fine for our part sizes; heavy for huge meshes | Works (Edge, Chromium; WebKit worker limits known) | LGPL dynamic, already handled | Native | Base |
| **B. A + selected permissive libs** | Exact truth; mesh libs only for checks/imports | Better for mesh imports and validation | Same | Apache/MIT | Native | **Recommended** |
| C. Hybrid mesh/B-rep truth | Two truths, drift | Faster previews | Same | OK | Degrades after mesh ops (Layerling's failure mode) | Reject |
| D. Introduce OCCT gradually | — | — | — | — | — | Already done (we are OCCT-first) |
| E. Migrate to occt-wasm/brepjs | Same kernel | Newer OCCT build, typed API | Same | Apache + LGPL | Same | Not justified now; revisit if replicad stalls. ARCHITECTURE §2 already lists occt-wasm as the fallback behind our interface |

**Recommendation B**, in small steps: keep OCCT B-rep as the only manufacturing truth. Implement split with OCCT half-space booleans (exact closed sections for free). Re-admit **Manifold (Apache-2.0) only as a validator/repair tool** for imported meshes and as an independent watertightness check of export meshes — this reverses the 2026-12-09 "Manifold dropped" decision and therefore needs an owner decision. Do not adopt three-bvh-csg.

## 7. Licensing and reuse recommendation

**Owner input (2026-12-14 [O]):** Charm Studio will not be commercialised; the owner is its only user. That removes the business-model conflict. AGPL-3.0 now matters in only one case: **publishing** code derived from Layerling (§13 also covers serving the app to other people over a network, which is not planned).

1. **Private, personal use:** the AGPL lets you modify and run Layerling-derived code for yourself with no obligation to release it. Copying is legally fine as long as it is never conveyed or served to others.
2. **The repository is public** (`BabyBlueKN/Charm-Studio`), and pushing there is conveying. Pushing Layerling-derived code is fine only if the combined program is licensed AGPL-3.0: add an AGPL-3.0 `LICENSE`, keep Layerling's copyright and licence notices on copied files, mark our modifications, and record the origin in `THIRD_PARTY_LICENSES`. Our other dependencies are compatible: MIT, ISC, Apache-2.0, BSL-1.0, LGPL-2.1 OCCT, and the OFL fonts, which ship as separate files. This would also settle the open question about the bundled AGPL Bambu presets.
3. **Otherwise:** keep the repository private, or keep to clean-room reimplementation (the default in this report until the owner chooses).
4. **Reuse is still selective for engineering reasons:** Layerling's modelling code produces meshes (split → `kind: "mesh"`), which breaks AGENTS rule 1. Copy only parts that are pure maths or planning and can be rebased on our OCCT kernel. Candidates are involute gear and thread profiles, split-connector placement, and the split-to-fit-bed planning. Anything built on Manifold or Three.js would need porting, so it is not a drop-in.
5. **Independently licensed dependencies** (manifold-3d, brepjs, occt-wasm, three-mesh-bvh) can be used under their own licences either way (AGENTS rule 14).
6. This is not legal advice; it is the plain reading of AGPL-3.0 §§2, 5, 13.

Recommended choice: **adopt AGPL-3.0 for Charm Studio** (one `LICENSE` file). This keeps the repository public, allows selective reuse with attribution and closes the Bambu preset question. Until the owner confirms, tasks stay clean-room.

## 8. Proposed integration architecture

### 8.1 Mirror (extends what exists)

- Command `mirror(ids, plane, {space: 'world'|'local'|'selection', copy: boolean})` where `plane = {origin, normal}`. Reflection matrix `F = I − 2nnᵀ` about the plane; new world = F · world; `matrixToTransform` already decomposes det<0 into flags + rotation, so **no schema change**.
- Presets: X/Y/Z through selection centre (today's behaviour), through world origin, through an anchor object's centre, through a picked face, numeric plane.
- `copy: true` duplicates and mirrors in one transaction (one undo step). Multi-object: one shared plane; groups reflected once as subtrees (existing `outermost`).
- Correctness: OCCT `mirror` produces a correctly oriented solid; tests assert positive volume, unchanged volume/area, mirrored bounds, boolean of mirrored part with original is valid, STL watertight (independent check), STEP re-import solid count.
- Cookie-cutter safety: stamps/cutters already carry a *manufacturing* mirror (readable artwork vs printed face, `commands.ts` L261). Mirror UI must not touch it; a test locks this.

### 8.2 Split (new, exact, non-destructive)

- New feature kind `planeCut { plane: {origin, normal} (node-local mm), keep: 'positive'|'negative' }` in `document/features.ts`, applied in the kernel after the base shape like other features: `shape.cut(halfSpaceBox)` (or `intersect`), with the half-space as a box much larger than the part's bounds. OCCT returns a closed solid with an exact planar section face.
- Command `split(ids, worldPlane, {keep: 'both'|'positive'|'negative'})`: converts the plane into each node's local frame; *keep both* duplicates the node and gives each copy the opposite `planeCut`; one transaction. The source stays fully parametric: editing the original's parameters updates both halves; deleting the feature undoes the split.
- Result validity: reject (with a clear message) an empty side, or a split that leaves multiple disjoint lumps unless the user opts to separate them (later: "separate lumps" command).
- UI: plane gizmo (drag along normal, rotate), numeric position/angles, live preview off-thread with generation cancel, as for other kernel jobs.
- FDM extras later (§9): connectors (dowel holes, pegs) as ordinary hole/solid features on the section — our own design.

### 8.3 Shape registry

```
packages/document  ShapeGeneratorDef { id, version, category ('basic'|'decorative'|'mechanical'|'charm'|'mounting'|'connector'),
                                       label, params: ParamDef[], defaults (from packages/defaults), validate, size, resize?,
                                       migrate(fromVersion, params) }
packages/kernel    generatorBuilders: Record<id, (params, oc) => Shape3D>   // pure, exact
node               GeneratorNode { kind: 'generator', generator: id, generatorVersion, params, features[] }   (schema 14)
```

- A unit test asserts every registered generator has a kernel builder, defaults within its own limits, a `validate` that rejects out-of-range input, a positive exact volume, and survives a save/reopen.
- Existing primitives migrate in later as generators (no forced migration in the first step). Cookie cutters, stamps, handles and DuoLock stay as their dedicated node kinds (their standard and migrations must not move); the catalog lists them alongside generators so the user sees one shape library.
- Every generator output is an ordinary solid, so mirror, split, groups, fillets and export work on it automatically.

## 9. Roadmap

| Step | Content | Gate |
|---|---|---|
| 0 | Owner approves §6 engine (B) and §7 licensing stance; decides on Manifold as validator | Owner |
| 1 | CX-L1 geometry compatibility harness | Tests green |
| 2 | CX-L2 generator registry + schema 14 | Migration + save/reopen tests |
| 3 | CX-L3 mirror plane/copy | Benchmarks recorded |
| 4 | CX-L4 split feature + UI | Watertight + STEP evidence |
| 5 | CX-L5 manufacturing validation service | Independent validation agrees |
| 6 | Generators: decorative (star, heart, polygon variants), mechanical (involute gear, thread, hinge, snap fit, screw boss), mounting/connectors (dowel, peg, dovetail, magnet pocket) — from public engineering formulas | Per-shape tests |
| 7 | Split connectors, split-to-fit-bed, image → relief / vector → CAD workflows on the same node model | Per feature |

## 10. First five Codex tasks (proposed; not dispatched)

Common rules for all five: read AGENTS.md in full; one worktree and branch per ID (`codex/cx-lN-…`) off current main; **do not open or use any Layerling source, tests or docs unless the owner has adopted AGPL-3.0 for Charm Studio (§7); then reuse only files named in the task, with attribution**; no changes to manufacturing standards, defaults of existing Charm parts, or saved-project behaviour except by versioned migration; every geometry operation gets unit tests with non-default parameters and a benchmark (median of ≥ 20 runs, part sizes 10, 100, 250 mm) recorded in TEST_RESULTS; return the standard completion report with "Recommended memory updates". Dispatch is on hold until step 0 is approved **and** the Codex sandbox lockout (KNOWN_ISSUES) is resolved.

- **CX-L1 • Geometry compatibility harness (P0).** Reserved: `packages/kernel/src/validation/` (new), kernel tests. Add test helpers that take an evaluated node and assert: solid count, positive volume, closed shell (OCCT `BRepCheck_Analyzer` valid, free-edge count 0), export STL is 2-manifold with consistent winding, STEP round-trip keeps solid count and volume within 1e-6 relative. Apply to every existing primitive, stamp, cutter and handle default. Acceptance: harness runs in `npm test`, current shapes pass or failures are filed as issues, timing table recorded.
- **CX-L2 • Shape generator registry (P0).** Reserved: `packages/document/src/generators/`, `packages/kernel/src/occt/generators/`, schema/migration files, catalog UI list. Implement §8.3 with two generators (regular polygon prism with corner radius; rounded slot), schema 13→14 migration, completeness test, inspector driven by `ParamDef`. Acceptance: add/edit/undo/save/reopen e2e; existing projects open unchanged.
- **CX-L3 • Mirror across arbitrary planes and mirror copy (P1).** Reserved: `commands.mirror` and tests, mirror UI in toolbar/inspector. Implement §8.1. Acceptance: tests for world/local/anchor/numeric planes, odd/even double mirror returns identity, mirror copy = one undo step, mirrored part unions validly with original, CX-L1 harness passes on results, stamp manufacturing mirror untouched.
- **CX-L4 • Exact plane split (P1).** Reserved: `document/features.ts` (new `planeCut`), kernel feature application, split command, plane gizmo in `render`. Implement §8.2 including keep both/one, numeric + interactive plane, off-thread preview with cancel. Acceptance: halves' volumes sum to the original within 1e-6 relative; section face is planar and closed; each half passes CX-L1; later boolean/fillet on a half works; STEP export contains both halves as solids; editing the source parameter updates both halves.
- **CX-L5 • In-app manufacturing validation (P2).** Reserved: `packages/kernel/src/validation/`, a "Check for printing" panel. Using exact geometry: open/invalid solids, wall thinner than nozzle-derived minimum, unsupported overhang area above the printer's angle, parts off the plate, overlapping bodies not grouped. Thresholds from `packages/defaults` / catalog, never hard-coded. Acceptance: fixtures with known defects detected; results agree with `npm run validate` on the same exports.

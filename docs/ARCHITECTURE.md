# Architecture

Status: Phase 0 decision record, 2026-12-09. Revisit at each phase gate.

## 1. Goals that drive the architecture

1. Exact geometry is the source of truth. Display meshes are disposable views of it.
2. The UI thread never runs heavy geometry. All kernel work happens in a worker.
3. Modules have one job each and talk through typed interfaces: kernel, 2D geometry, document, rendering, typography, image processing, print optimization, printer/filament catalogs, export.
4. Local-first. No server is needed to model, save or export.
5. Millimetres are the only internal unit.

## 2. Technology decisions

| Concern | Choice | Licence | Why | Rejected alternatives |
|---|---|---|---|---|
| UI | React 19 + TypeScript, Vite | MIT | Mature, typed, fast HMR, large ecosystem. | Svelte/Solid: smaller CAD/3D ecosystem. |
| State | Zustand + Immer patches | MIT | Small store; Immer patches give exact, cheap undo/redo transactions. | Redux: more boilerplate, same model. |
| B-rep kernel | OpenCascade (OCCT 7.x/8.x) WASM via `replicad` + `replicad-opencascadejs` | OCCT: LGPL-2.1 + exception; replicad: MIT | Only mature open B-rep kernel that runs in the browser: exact primitives, booleans, fillets, chamfers, drafts, lofts, sweeps, shells, STEP I/O. | JSCAD/Manifold-only: mesh kernels cannot export real STEP or do exact fillets/drafts. `occt-wasm`: promising, younger; kept as fallback behind our interface. |
| Mesh booleans + validation | Manifold (`manifold-3d`) | Apache-2.0 | Guaranteed-manifold mesh booleans; fast; used for watertightness checks and preview-speed booleans when needed. | CGAL (GPL). |
| 2D contours | Clipper2 via `clipper2-ts` 3.0.0 (pure TypeScript port), integer coordinates at 1e-4 mm | BSL-1.0 | Robust polygon offset/boolean with holes, used from Phase 2. | polygon-clipping: no offsets; clipper2-js: older port. |
| Rendering | Three.js (WebGL2) + `three-mesh-bvh` | MIT | Widest browser support, mature tooling, BVH picking. WebGPU renderer can be adopted later behind the same `render` package. Path tracing via `three-gpu-pathtracer` in Phase 9. | Babylon.js: fine but heavier; raw WebGPU: browser coverage. |
| Worker RPC | Comlink | Apache-2.0 | Typed async RPC with transferables. | Hand-written postMessage. |
| Storage | IndexedDB via `idb` | ISC | Autosave, recovery, local project library. | localStorage: size limits. |
| Icons | lucide-react | ISC | Consistent, tree-shakeable. | |
| Unit / geometry tests | Vitest | MIT | Fast, TS-native, runs WASM in Node. | Jest. |
| Browser tests | Playwright | Apache-2.0 | Real Chromium, screenshots, traces. | Cypress. |
| Independent validation | Python + trimesh/numpy (now); FreeCAD headless (when installed); Bambu Studio CLI (Phase 7) | MIT / LGPL / AGPL (used only as external tools) | Measurements made by code we did not write, on exported files. | Trusting our own displayed dimensions. |

### 2.1 OCCT licence note
OCCT is LGPL-2.1 with the Open CASCADE exception. We load it as a separate, unmodified WASM + JS file fetched at runtime, so users can replace it. We keep its licence text in `THIRD_PARTY_LICENSES` and do not statically merge it into our bundle chunk. Re-review before any commercial distribution.

## 3. Repository layout (npm workspaces)

    apps/web                 React application (shell, workspaces, panels, tools)
    packages/core            math (vec3, quaternions, matrices), units, ids, Result/error types
    packages/defaults        central, versioned manufacturing + modeling defaults
    packages/document        project data model, commands, undo/redo, serialization, migrations
    packages/kernel          kernel interface, OCCT implementation, worker, evaluation cache, tessellation, STEP/STL
    packages/render          Three.js viewport, camera, gizmos, picking, grid, scene sync
    packages/persistence     IndexedDB project store, autosave, crash recovery
    packages/catalog         Bambu printer + filament catalog, setup checks, plates, arrangement
    packages/printopt        feature regions per part, print strategies, print plan
    packages/bambu3mf        Bambu Studio 3MF project export: writer, configuration, prime tower (fflate)
    packages/sketch          2D sketches: constraint solver, profiles (closed regions, holes, paths), editing helpers (pure TS)
    packages/mesh            imported models as triangle meshes: health check, straight cut, proof of the result (Manifold). Runs in the model worker, `apps/web/src/split/worker.ts`
    packages/learning        what the person decided and an estimate from it (W-72); pure TS, the store is passed in
    packages/io              file formats (STL writer/reader now; 3MF, OBJ, DXF, SVG later)
    tools/validate           independent Python validation scripts (not shipped)

Phase 2 added `contours` (PNG/SVG import, tracing, smoothing, width analysis, thickening, validation; Clipper2) instead of the planned `geometry2d` + `imaging` split, because the two share every data type. It runs in its own Web Worker (`apps/web/src/contours/worker.ts`); the document stores the result as a `profile` node (closed regions in mm plus a height), and the kernel extrudes it to an exact B-rep. Phase 3 put the stamp, cutter and handle geometry in `contours` too (`draft.ts`, `stamp.ts`, `cutter.ts`: pure 2D/2.5D maths producing planar polygon faces), not in a separate `stamp` package, because it works on the same regions. The kernel depends on `contours` and turns those faces into exact OCCT solids (`occt/faceted.ts`: one shell with shared vertices and edges, built with `TopoDS_Builder`, no sewing); the handle is built with OCCT directly (`occt/handle.ts`). The document stores `stamp`, `cutter` (refers to its stamp) and `handle` nodes (schema 3). For these faceted parts the display mesh and volume come straight from the planar faces (`occt/meshFaces.ts`; exact, since every face is flat), which is several times faster than OCCT meshing; exports still tessellate the B-rep. Phase 4 added `typography` (HarfBuzz via harfbuzzjs: font loading and metrics, shaping, layout, curved text, and `textArtwork`, which adds the stroke check and optional thickening from `contours`). It runs in the text worker (`apps/web/src/text/worker.ts`, which signals when its top-level `await` for the HarfBuzz wasm has finished, because messages sent earlier would be lost); `apps/web/src/text/fonts.ts` holds the font registry (bundled fonts in `public/fonts`, user fonts in IndexedDB through `persistence.FontLibrary`), answers only the latest request and restarts the worker to cancel a superseded check. The document stores text as settings plus generated outlines (`text` nodes, and `artwork.text` on text stamps, schema 4), so the kernel never needs fonts: it extrudes `text` nodes like profiles. Backing shapes live in `contours/backing.ts` and are applied by `contours/stamp.ts` from the stamp's `backing` settings. Phase 5 added `catalog`: `data/bambu.json` is generated from the installed Bambu Studio's own profiles by `tools/catalog/extract-bambu.ts` (printers with their presets, extruders and reach, PLA/PETG products with presets, temperatures, flow and official colours, AMS limits, nozzle hardness), and is loaded on demand (`@charm-studio/catalog/bambu`, 19 kB gzip). `catalog.ts` checks a printer setup (nozzle sizes, materials, flow, mixed nozzle support, plate type) and filaments against it; `plates.ts` holds the plate geometry (plate k at x = k × pitch, pitch = width × 1.2), placement checks and the MaxRects arrangement. The document stores the printer setup, filament slots and plates (`project.printing`, nodes' `filamentId`, schema 5); saved printers and custom filaments live in IndexedDB (`persistence.PrintingLibrary`). Geometry never depends on the printer. Phase 6 added `printopt` (`features.ts` derives each part's feature regions from its own parameters and exact height; `strategy.ts` turns them, the printer setup and Bambu's process presets from the catalog into a print plan: base preset, per-object settings and height ranges with exact layer division, nozzle plan) and `bambu3mf` (a minimal Bambu project writer used by `tools/printopt/compare.ts` to slice plans with the real Bambu Studio CLI; Phase 7 builds the in-app export on it). The app computes the plan in `printing.planFor` from the document and kernel bounds, so it follows every change; the strategy is stored in `project.printing.optimisation` (schema 6). Phase 7 made `bambu3mf` the project export: `config.ts` builds the complete configuration from Bambu's preset files (bundled as `@charm-studio/catalog/presets`, resolved by `catalog/presets.ts`), `project.ts` assembles parts, plates, filaments, per-part settings and ranges from the document, the plan and the kernel's export meshes, and `tower.ts` places the prime tower. The app builds the report in `printing.exportReport` and the file in a worker (`apps/web/src/export/worker.ts`, which loads the presets on first use); the meshes come from the kernel worker. `printopt.primeTowerGroups` makes parts on plates with several filaments share layer heights, because Bambu Studio requires it. Phase 8 added `sketch` (pure: sketch data, a Levenberg–Marquardt constraint solver with minimum-norm steps so free geometry moves least, rank-based degrees of freedom and redundancy, and profile extraction with union-find on coincident points and even–odd nesting). The document stores `sketch`, `loft` and `sweep` nodes and a `features` list on every node (`document/features.ts`, schema 7). The kernel (`occt/advanced.ts`) turns sketch segments into exact OCCT edges (lines, three-point arcs, circles), extrudes, drafts (OCCT draft on the side faces; ruled lofts between offset outlines where OCCT's draft fails, e.g. on full cylinders), revolves, lofts and sweeps, and applies the feature history after the base shape and before the transform; the feature list is part of the geometry key, without suppressed features. `Evaluator.properties` measures volume, area, centre of mass and the minimum distance between two objects on the B-rep. The sketch editor (`apps/web/src/sketch`) solves on the page; sketches are limited to 600 points and 750 constraints to keep that fast.

Dependency direction (enforced by package.json deps and, since Phase 10, by `npm run lint`: `eslint.config.js` lets a package's source import only the workspace packages it declares, Three.js only in `render` and the app, React only in the app):

    core <- defaults <- document <- kernel
            defaults <- learning (used by apps/web and tools)
            defaults <- render (colours of the 3D views in the light and the dark theme, viewColours.ts)
                 contours ---------------^
                 contours <- typography (used by apps/web only)
       sketch <- document, kernel, apps/web
              document <- catalog (used by apps/web only)
   document, catalog <- printopt (used by apps/web and tools)
   catalog, document, printopt <- bambu3mf (used by apps/web in the export worker, and tools)
                          ^           ^
                          |           |
                 render ---+     io --+
                          ^
                     apps/web (may import everything)

**Opened STEP files** (W-26b). `packages/kernel/src/stepReader.ts` starts a second geometry worker for one file, so the open design keeps working, Cancel really stops, and a file that breaks the reader or fills its memory touches nothing else. `occt/step.ts` reads the solids with `STEPControl_Reader`, which turns every unit into millimetres. This OpenCascade build has no `STEPCAFControl_Reader`, so `packages/io/src/step.ts` takes names and the unit from the text; a name is matched to its solid through the entity it was made from. Each solid is stored in its node as OpenCascade's own binary B-rep (`BinTools`), deflated, in base64, with its origin in the middle of its base: a part of 1,174 faces takes 146 kB, against 4.7 MB of STEP. Parts have one scale factor, not three, because the build cannot stretch a B-rep in one direction. `occt/bounds.ts` finds exact bounds by asking OpenCascade only for faces that can reach past the corners of a shape; for every face it took 28 s on that part.

**Opened 3D models** (`apps/web/src/split`). A model from a file is not part of a project and changes no project schema. One worker holds one model: the file read by `packages/io`, its parts as meshes, the cutting library. The page keeps only what it draws (`PartsView` in `render`) and a recipe: height, quarter turns, and the cuts as planes with the middle, area and reach of each chosen place. The original file and the recipe are kept in their own browser database (`ModelLibrary`); opening a model again makes its cuts again. Closing a model ends its worker, which frees the memory and drops late answers. While the cut is moved, `outlines` finds its places in well under 0.2 s; the cut finds them again exactly, and asks again when the two differ.

`render` never imports `kernel` internals; it consumes plain mesh buffers. `kernel` never imports React or Three.js.

## 4. Data model

A **Project** holds a scene tree of **Nodes**, project settings, and (later) printer/plate config.

    Project { schemaVersion, id, name, units:'mm', nodes: Record<NodeId, Node>, rootIds: NodeId[], settings, createdAt, modifiedAt }

    Node (common) { id, name, parentId, transform, visible, locked, role:'solid'|'hole', color }
      PrimitiveNode { kind:'primitive', primitive: 'box'|'roundedBox'|'cylinder'|'tube'|'sphere'|'cone'|'pyramid'|'torus'|'wedge'|'polygon', params }
      GroupNode     { kind:'group', op:'union'|'intersect', childIds }   // holes subtract, Tinkercad-style
      ProfileNode   { kind:'profile', regions, height }                  // Phase 2
      StampNode     { kind:'stamp', artwork:{detail, silhouette, source}, settings }   // Phase 3
      CutterNode    { kind:'cutter', stampId, settings }                 // outline follows the stamp
      HandleNode    { kind:'handle', settings }
      TextNode      { kind:'text', text, regions, heightMm }             // Phase 4
      SketchNode    { kind:'sketch', sketch, operation: extrude{depthMm, draftDeg, symmetric} | revolve{angleDeg} }   // Phase 8
      LoftNode      { kind:'loft', sections:[{sketch, zMm}], ruled }
      SweepNode     { kind:'sweep', profile, path }
      ImportedNode  { kind:'imported', shape, scale, source:{fileName, unit} }   // schema 26, exact solid from a STEP file
      every node: features?: Feature[]   // fillet, chamfer, shell, linearPattern, circularPattern; each can be suppressed
      every node: filePrint?: FilePartSettings   // schema 27, with printing.fromFile: print settings of an opened 3MF, only when the user chose them. Schema 28 adds its painting (packed), helper shapes, and what holds for a height, an object or a plate

    Transform { position: Vec3 (mm), rotation: Vec3 (deg, XYZ intrinsic), scale: Vec3 }

Rules
- Parameters are the truth. Changing a box's width edits `params.width`; it does not bake into a mesh.
- Group booleans are non-destructive: children stay editable; ungroup restores them.
- A node's world transform = parent world × local. Groups evaluate children in group space.
- Semantic tags (`feature: 'backing'|'raisedDetail'|...`) are attached to nodes/faces from Phase 3 for print optimization.

### 4.1 Commands, undo/redo
Every edit is a command that runs inside `document.transact(label, draft => ...)` using Immer `produceWithPatches`. The history stores `{label, patches, inversePatches}`. Continuous gestures (gizmo drags) are coalesced into one transaction. History depth default 200.

### 4.2 Persistence and migration
- Native file: `.wcad` JSON (UTF-8), `{ format:'charm-studio-project', schemaVersion, project }`. Files written before the rename (`format:'web-cad-project'`) still open. Browser storage (IndexedDB `web-cad`, `web-cad-fonts`, `web-cad-printing` and the `web-cad:` session keys) keeps its old names so existing autosaves survive. Later versions may become a zip with embedded assets.
- `migrations[n]` upgrades schema n → n+1; loading always runs the chain. Unknown future versions are refused with a clear message.
- Schema 29 lets a design remember two things (`packages/document/src/remembers.ts`): the drawing of a drawn cookie (`artwork.drawing`: the sketch, and a mark of the outlines made from it) and what Ungroup took apart (`design.ungrouped`: the first outlines, written as runs of the points of their pieces, with any other point as it is). A design with neither is still written as 28. Both are checked by themselves on loading: one that is broken, too large or no longer true is dropped, never the design. The kernel and the export never read them.
- Schema 31 remembers the materials of an opened 3MF (`printing.fromFile.types` by filament, `filePrint.types` by part, one entry for each place that prints and for what is in its object, made by `openedMaterials` in `packages/printopt`), so that `fileRules` can compare the plan with the file as it was opened and support without a gap does not weld itself to a part. The migration makes nothing up for older designs, and a design without these fields is still written as 30 with texts on a model (`texts` on a mesh, schema 30), else as 28 or 29.
- Autosave: debounced (1 s) to IndexedDB after every committed transaction; on startup, an unclean shutdown offers recovery.
- All loaded files are validated against a schema before use (never `eval`, never trust shape).

## 5. Geometry evaluation pipeline

    document change
      -> scene diff (which node hashes changed)
      -> kernel client: evaluate(requests, generation)
           worker: for each dirty node, bottom-up:
             cache hit? (key = hash(kind, params, role, child keys))  -> reuse OCCT shape
             else build shape with OCCT, store in LRU cache
             tessellate for display (tolerance by render mode), extract edges
             compute exact bbox + volume (BRepBndLib / GProp)
           <- transfer Float32Array/Uint32Array buffers
      -> render: replace only changed meshes

- Local transforms of top-level objects are applied on the GPU for display; they do not trigger re-tessellation. Transforms are applied in the kernel only where they matter (inside boolean groups, exports, measurements).
- Every request carries a generation number. The worker skips work for superseded generations between steps; the client drops stale replies. A hard timeout restarts the worker (state is rebuilt from the document, which is the truth). Since Phase 10 an uncaught worker crash does the same: the client restarts the worker, replays the last request and tells the user; a second crash on the same request is reported as an error instead of looping.
- Export uses a separate, fine tessellation (chordal deviation ≤ 0.005 mm) or exact STEP, never the display mesh.

## 6. Rendering

- Render on demand (only when camera, scene or selection changes); idle viewport costs ~0 GPU.
- Modes (`render/viewport.ts`):
  - Performance: Lambert shading, coarse tessellation, pixel ratio 1, edges.
  - High-quality CAD (default): physically based materials with the filament's finish (`render/materials.ts`: matte, silk, glossy, translucent, metallic, sparkle, carbon, wood, from the Bambu product name), a pre-filtered room environment plus direct lights, fine adaptive tessellation, MSAA, edges. While frames take over 25 ms it draws at pixel ratio 1 and restores full resolution 300 ms after motion stops.
  - Photorealistic (opt-in, `render/photoreal.ts`): progressive accumulation rather than path tracing. Every frame renders one sample with a sub-pixel camera jitter (anti-aliasing), a key light jittered over a small disc (soft shadows) and one shadowed sky direction drawn cosine-weighted from the hemisphere (the average is sky light with ambient occlusion), with clearcoat, sheen and transmission materials and environment reflections, into a float buffer. The image is tone-mapped and composited over the chosen background (light, dark, white studio with a shadow-catching ground, or the build plate). It stops after the chosen number of samples (64 / 256 / 1024) and restarts when the view or scene changes. The gizmo is drawn on top; edges and the selection tint are left out.
- Display tessellation adapts to the part (`displayTessellationFor`: chordal tolerance = 0.018 % of the bounding box diagonal in quality mode, 0.005–0.05 mm; 0.1 % in performance mode, 0.02–0.25 mm; angular tolerance fixed), so small parts are finer and large ones are not over-meshed. Geometry with the same key shares one GPU buffer.
- Picking: raycast against BVH-accelerated meshes; face and edge ids map back to kernel topology for snap-to-face and workplanes.
- Gizmos: translate/rotate/scale with grid snapping and numeric overlay; drags update a GPU-only transform preview and commit one transaction on release.

## 7. UI shell

Top toolbar (file, edit, undo/redo, booleans, align, measure, export) · left sidebar (primitive library, later sketches/cookie/text tools) · centre viewport · right inspector (context-sensitive parameters, transform, appearance) · object tree · status bar (units, snap, selection size, validation, worker status).
Workspaces (General CAD, Cookie Cutter Studio, Text & Stamp Studio, Print Preparation, Materials & Printers) appear only when functional; no placeholder controls.

## 8. Security

- Uploaded SVG (Phase 2) is parsed into geometry by our own parser; never inserted into the DOM. Fonts are parsed in a worker; malformed files fail gracefully.
- Project JSON is schema-validated; size limits on imports.
- Strict CSP for production builds; no remote code at runtime.
- Dependencies reviewed for licence and audited (`npm audit`) in CI.

## 9. Performance budgets (to be measured, not assumed)

| Interaction | Target |
|---|---|
| Orbit/pan/zoom | 60 FPS on modern desktop |
| Moderately complex cookie project | ≥ 30 FPS |
| Transform feedback | < 100 ms |
| Parameter edit → visual | immediate preview; geometry when ready; stale jobs cancelled |

Benchmarks live in `apps/web/e2e/perf` and results go into TEST_RESULTS.md with hardware details.

## Charm P1 geometry update (2026-12-12)

Part settings store the geometry revision. Schema 8 and earlier migrate to legacy. The inspector previews replacements per part and dispatches the existing undoable setting command. The cutter section is shared between the inspector and contour worker. The kernel exports the resulting shell. See CHARM_TRACE.md.

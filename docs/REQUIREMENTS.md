# Requirements

The verbatim product specification is in [SPEC_ORIGINAL.md](SPEC_ORIGINAL.md). This file turns it into numbered, testable requirements, records interpretations, and tracks status.
Status: `planned` · `in-progress` · `done` (implemented **and** tested) · `blocked` (with reason).

## Engineering priorities (spec §0)
1 geometric correctness · 2 functional reliability · 3 manufacturing practicality · 4 data integrity/security · 5 UX · 6 performance · 7 maintainability · 8 visual polish. Print optimisation: maximise speed subject to quality, accuracy and strength.

## Phase 1 — CAD foundation

| ID | Requirement | Acceptance criteria | Status |
|---|---|---|---|
| P1-UI-1 | Professional app shell: toolbar, left library, viewport, inspector, object tree, status bar | All visible controls work; Playwright smoke test opens app with no console errors | done: e2e "loads … no console errors"; every toolbar control is wired |
| P1-VP-1 | Interactive 3D viewport with orbit, pan, zoom, build plate grid | Navigation works with mouse + trackpad; FPS measured | done (mouse): orbit FPS measured, see TEST_RESULTS; trackpad not yet tested on hardware |
| P1-PR-1 | Parametric primitives: box, rounded box, cylinder, tube, sphere, cone, pyramid, torus, wedge, polygon | Exact B-rep; volume and bbox match analytic values within 1e-6 relative (kernel) and ±0.01 mm (exported STL bounds) | done: 28 kernel tests + 10/10 independent STL checks |
| P1-SEL-1 | Click select, shift multi-select, box/escape clear | e2e test | done: e2e click / shift-click / Escape / box select |
| P1-TR-1 | Move/rotate/scale gizmos, uniform + non-uniform scale | Snapped values exact; one undo step per drag | in-progress: gizmos work and one drag = one undo step (manual browser check only, no automated gizmo test). Groups cannot be resized yet; tube, cone and polygon resize uniformly in XY |
| P1-TR-2 | Precise numeric position/rotation/size editing | Typed value equals stored value; bbox reflects it | done: e2e numeric + expression entry; invalid input rejected |
| P1-WP-1 | Workplanes: build plate default; set workplane on a picked face; reset | New objects land on the active workplane | in-progress: set-on-face and reset work (manual browser check); no automated test yet |
| P1-SN-1 | Snap to grid with configurable increment; snap to object faces when dropping | Unit tests for snap math | in-progress: grid snap and place-on-face implemented; snap math has no unit test yet |
| P1-TREE-1 | Object hierarchy: rename, hide, lock, group/ungroup, duplicate, delete, mirror | Unit + e2e tests | done: unit tests for group/ungroup/mirror/duplicate/delete; rename, hide and lock checked manually |
| P1-AL-1 | Align min/centre/max on X/Y/Z to selection bounds or a key object; distribute | Unit tests with known bounds | done: unit tests (align to selection and to key object, distribute) |
| P1-BOOL-1 | Boolean union, subtract (holes), intersect, non-destructive | Volume tests against analytic results (e.g. box − cylinder) | done: kernel tests + e2e STL volume of box − cylinder within 0.05 % |
| P1-UNDO-1 | Undo/redo for every edit | Property test: N random commands then N undos returns to initial state | done: random-command property test + e2e |
| P1-SAVE-1 | Save/open native `.wcad` with schema version + migrations; autosave + recovery in IndexedDB | Round-trip test; corrupted-file test | done: round-trip, migration and corrupt-file unit tests; e2e save/open, autosave reopen, crash recovery |
| P1-EXP-1 | STL (binary) export from fine tessellation | Independent Python validation: watertight, volume, bounds | done: 10/10 independent trimesh checks (watertight, volume, bounds ±0.01 mm) |
| P1-EXP-2 | STEP export from exact B-rep | Re-import STEP into an independent tool; compare bbox/volume | done: 13/13 STEP fixtures re-imported in FreeCAD 26.3 match analytic volume and bounds (docs/TEST_RESULTS.md) |
| P1-PLATE-1 | Drop to build plate | min Z = 0 exactly after action | done: unit test (min Z = 0 exactly) |
| P1-MEAS-1 | Selection dimensions in status bar from exact bbox | Matches kernel bbox | done: readout comes from exact B-rep bounds; e2e checks the measured size |

## Phase 2 — Image, SVG and contour engine

| ID | Requirement | Acceptance criteria | Status |
|---|---|---|---|
| P2-IMP-1 | Import PNG (and other browser-decodable bitmaps) and SVG | Decoded off the UI thread; hostile/oversized input refused with a readable message | done: worker decode (createImageBitmap + OffscreenCanvas), 16 MP limit, strict SVG parser (no entities, size/element limits); e2e PNG, SVG and broken-file tests |
| P2-BG-1 | Background removal (transparent pixels, border colour, none, automatic) | Unit tests per mode | done: raster unit tests |
| P2-VEC-1 | Vectorisation; SVG keeps its vector geometry | Traced PNG agrees with the exact SVG | done: independent shapely IoU 0.995 (footprint) and 0.97 (ink) |
| P2-SM-1 | Smoothing and noise removal that keep corners and size | Corners pinned; longest side exact | done: unit tests; 65.000 mm footprint checked independently |
| P2-SIZE-1 | 65 mm longest side by default, transparent margins ignored, aspect kept; box size option | ±0.01 mm | done: SVG detail/silhouette and PNG silhouette 65.000 mm (shapely); PNG ink within half a pixel (64.98 mm) |
| P2-HOLE-1 | Holes and counters detected and kept | Hole counts preserved through thickening | done: 14 holes in, 14 out (shapely check) |
| P2-WID-1 | Feature-width and gap analysis with highlighted problem areas | Thin parts and narrow gaps drawn in the preview | done: analysis unit tests; preview marks thin (red, ringed), gaps (orange), added (green) |
| P2-THK-1 | Intelligent thickening to the minimum width (1 mm in the spec; 0.5 mm default since 1.1.4 by the owner's decision; overridable) without merging, closing counters or eroding artwork | Independent checks: contains original, no merges, spacing kept, holes unchanged | done: shapely checks pass on the goat; unthickenable parts reported with alternatives (enlarge, lower minimum, adjust spacing) |
| P2-REP-1 | Geometry repair (touching boundaries, specks, pinholes) | Valid polygons only | done: repair + validation; shapely `is_valid` on every output |
| P2-UI-1 | Import screen: threshold, background, invert, smoothing, noise, minimum width/gap, outline thickness, size and aspect, before/after | Every control works; no placeholder | done: e2e covers file, size, extrusion; other controls checked manually (self-review) |
| P2-SOLID-1 | Imported outline becomes an exact solid that can be resized, used as a hole, saved and exported | Volume = area × height; STL/STEP validated | done: kernel tests; independent STL (trimesh) and STEP (FreeCAD) volume equals shapely area × 3 mm to 1e-5 |

## Phase 3 — Stamps, cutter and handle

| ID | Requirement | Acceptance criteria | Status |
|---|---|---|---|
| P3-DEB-1 | Debossing stamp: 4.0 backing + 3.0 raised = 7.0 mm; raised tops are the artwork exactly | Exact solid; heights and top width measured independently | done: kernel tests; FreeCAD sections of the exported STEP (7.0 total, top 1.0005 mm at 0.005 below the top) |
| P3-DRAFT-1 | 3° per side draft (spec; default 5° since 1.1.4 by the owner's decision), outward toward the base; 1 mm top → 1.31445 mm base at 3°, 1.52496 at 5° | Regression test; independent measurement | done: `draft.test.ts` regression; FreeCAD 1.31392 mm at 0.005 mm above the base (1.31445 at the base) |
| P3-FIL-1 | Root fillet, on by default, configurable radius | Fillet never bridges separate details | done: auto fillet up to 0.6 mm in the profile; the flare is limited by a Voronoi room check and crossings are repaired; the goat stamp is a valid solid. Per-detail radius is not reduced separately (the whole flare is scaled, reported) |
| P3-EMB-1 | Embossing: 6.5 backing, 3.0 engraving, 3° draft; remaining thickness measured, error below the minimum (1.2 mm) | 1.9 mm nominal measured | done: FreeCAD sections (floor at 3.5, recess ceiling at 1.6 → 1.9 mm); too-thin settings refused (unit + e2e) |
| P3-REC-1 | Handle recess 15.5 × 15.5 × 1.6, intelligent placement (contact-weighted, not bbox centre), manual override. **1.1:** replaced by the owner's V3 socket (15 × 15 × 2.0, 40° chamfer, locating pin); design-following backings grow under it | Sections; placement test | done (1.0): FreeCAD section 15.5 × 15.5 at 1.595 mm, none at 1.605; auto placement + manual pose with "does not fit" warning (unit tests). 1.1: see TEST_RESULTS 1.1 |
| P3-HND-1 | Handle: 15 × 15 × 1.5 base, editable body | Sections | done: FreeCAD base 15 × 15, 1.5 thick; stem, flare and grip editable |
| P3-CUT-1 | Silhouette cutter: 1.0 mm clearance per side (never less), 20 mm, 1.0 edge, 3.0 wall, 7.0 lip, outside taper only, vertical inner wall | Sections ±0.01 mm per side | done: FreeCAD clearance 1.005 per side, edge 1.0, wall 3.0 at 3 mm, lip 7.0, inner wall the same at every height |
| P3-UI-1 | "Add cookie set" from imported artwork; inspector for stamp, cutter and handle; cutter cross-section | e2e | done: e2e goat → three parts, emboss switch, too-thin error, undo, cutter height edit, section view |
| P3-FILE-1 | Schema 3 with migration | Migration test | done: unit tests (schema 2 → 3, validation of hostile values) |
| P3-VAL-1 | FreeCAD validation of exported parts | Independent checks | done: 12 new STEP/STL cases in `npm run validate`, 45/45 pass |

## Phase 4 — Text, fonts and backing shapes

| ID | Requirement | Acceptance | Status |
|---|---|---|---|
| P4-FONT-1 | Bút Lụa as the default font, only after licence verification | Hash, licence, coverage checked; licence file shipped | done: SHA-256 equals the publisher's; OFL 1.1 with OFL.txt and FONTLOGs bundled; 146 Vietnamese letters + ₫ present; test sheet rendered |
| P4-FONT-2 | Font picker with search and live previews; user font import (stored locally, never redistributed) | e2e | done: list drawn in each font (CSS FontFace), search, TTF/OTF import into IndexedDB keyed by SHA-256, remove; e2e checks the project file holds no font data. WOFF/WOFF2 refused with a message |
| P4-SHAPE-1 | Shaping with kerning, ligatures, Vietnamese marks; missing glyphs reported | Unit tests | done: HarfBuzz; NFC = NFD output test; missing characters named in a warning |
| P4-SIZE-1 | Capital height 10.0 mm physical from the font's cap height | Independent measurement | done: unit tests; FreeCAD measures DejaVu "H" extruded: 10.0 mm (see TEST_RESULTS) |
| P4-FMT-1 | Letter and line spacing, alignment, bold (separate from minimum stroke), slant | Unit tests | done |
| P4-CURVE-1 | Arc (by radius or angle), circle, ellipse; up or down; cursive joins kept | Unit tests | done: continuous warp, area within 1 %, overlap warning |
| P4-STROKE-1 | Detect thin strokes; offer alternatives; thickening separate from bold | e2e | done: warning with the capital height that fixes it; thickening opt-in (interpretation I-14) |
| P4-BACK-1 | Backing shapes: follows design, pill, rectangle, square, rounded rectangle, circle, ellipse, star, cloud, heart, custom | Kernel tests, FreeCAD | done: every shape builds a valid stamp around Vietnamese text (kernel test); manual 70 × 30 pill measured in FreeCAD |
| P4-BACK-2 | Auto fit (minimal, design centred, never scaled) and manual size; too small → error with the minimum and fixes | Unit + e2e | done: "too small" names the minimum, one-click "use it" / "fit automatically"; auto fit grows for the handle recess |
| P4-UI-1 | Text tool: add 3D text or a text stamp; edit text in place; inspector controls | e2e | done: `text.spec.ts` (2 tests) |
| P4-FILE-1 | Schema 4 with migration | Unit tests | done: schema 3 → 4 adds the automatic backing and `text: null`; hostile text values refused |

## Phase 5 — Printers, filaments and plates

| ID | Requirement | Acceptance | Status |
|---|---|---|---|
| P5-CAT-1 | Versioned Bambu printer catalog taken from Bambu Studio, not typed by hand | Independent check against the installed profiles | done: 16 printers from Bambu Studio 02.09 profiles 02.09.00.89 (presets, bed, height, extruders and their reach, speeds, layer heights, AMS type); `tools/validate/catalog.py` re-reads the profiles with its own resolver: 43/43 checks pass |
| P5-CAT-2 | Bambu Lab filament catalog with official colours (every material since W-22) | Same check | done: 51 products (7 support materials, marked), 342 colours (names and hex from `filaments_color_codes.json`), presets per printer and nozzle with bed temperature per plate, max flow, density, drying, AMS compatibility; `tools/validate/catalog.py` 125/125 against the profile release 02.09.00.89 |
| P5-CAT-3 | Other vendors' filaments with colours and the source of their print settings (W-22) | Unit (`vendors.test.ts`) + Bambu Studio CLI (`tools/bambu/check-filaments.ts`) + e2e | done: 10 brands (owner's list, 2026-12-15), 318 products, 2,979 colours. Settings come from the first of: Bambu Studio's own preset, the vendor's published preset, the profile the vendor names, the OrcaSlicer library, Bambu Studio's general preset of the same material; otherwise none, with the reason. Not test printed |
| P5-PRN-1 | Printer manager: model, nozzle size, material and flow per nozzle, plate type; save named setups | e2e | done: Printer dialog; saved printers in IndexedDB survive reload; A1 0.2 and X2D 0.2 + 0.4 offered as starting points |
| P5-PRN-2 | Refuse setups Bambu Studio cannot slice; offer alternatives | Unit + e2e | done: X2D 0.2 + 0.4 refused (no Bambu Studio 02.09 preset mixes sizes; see I-5) with "use 0.2 mm on every nozzle" / "use 0.4 mm…"; unknown sizes, flows and nozzle materials refused |
| P5-FIL-1 | Filament slots: catalog product + colour, or custom (vendor, type, temperatures, density, flow); per-part assignment | Unit + e2e | done: Filaments tab, inspector "Prints with"; viewport shows the filament colour; incompatible, too hot, abrasive-on-soft-nozzle, AMS and plate-type warnings; W-22: one picker with search, brand, material, named colours, recently used and the settings source (`filament-picker.spec.ts`), and a warning for materials that need a closed printer |
| P5-PLT-1 | Multiple plates, named; parts belong to the plate under their centre | Unit + e2e | done: plate bar, rename, add, remove (refused while a plate holds parts), excluded zones and nozzle reach drawn |
| P5-ARR-1 | Automatic arrangement with spacing and edge margin, adding plates as needed; locked parts stay | Unit (200 random parts, no overlap) + e2e | done: MaxRects on exact bounding boxes; 200 parts in 2.1 ms; one undo step |
| P5-CHK-1 | Placement checks: off plate, outside reach, excluded zone, too tall, below plate | Unit + e2e | done; changing printer keeps parts on their plates and reports what no longer fits |
| P5-FILE-1 | Schema 5 with migration | Unit tests | done: 4 → 5 adds `printing` with no printer chosen; hostile printing data and missing filament references refused |

## Phase 6 — Print optimisation

| ID | Requirement | Acceptance | Status |
|---|---|---|---|
| P6-REG-1 | Feature regions from the geometry's own parameters (backing, transition, raised/engraved detail, recess, lip, wall, blade, handle base, text) | Unit tests incl. non-default sizes | done: `printopt/features.ts`; deboss, emboss, cutter, handle zones; non-upright parts get one region and a note |
| P6-STR-1 | Strategies: Maximum Speed, Balanced, Maximum Detail, Intelligent Cookie Cutter (default), Custom | Unit + e2e | done: presets chosen from Bambu Studio's own process profiles; custom layers limited to the machine's range |
| P6-STR-2 | Fast structural regions, fine precision regions, exact boundaries | Real slicer | done: Bambu Studio 02.09 CLI; layers land on 1.6 / 4.0 / 7.0 mm; detail outer walls 60 mm/s, backing faster |
| P6-STR-3 | Measured comparison of strategies | Slicer times | done: teddy set on A1 0.2, X2D 0.2, X2D 0.4 (TEST_RESULTS Phase 6) |
| P6-NOZ-1 | Mixed nozzle where supported; otherwise explain and offer alternatives | Unit + UI | done: X2D plan shows wanted vs used nozzle, why, and alternatives (I-5) |
| P6-VID-1 | Apply the supplied video's recommendations where they fit | Source recorded | done: gap closing radius 0.01 mm on detailed parts; resolution 0.004 mm in Maximum Detail; arc fitting from the preset (I-20) |
| P6-UI-1 | Optimise tab showing the plan per part and height range, recomputed on every change | e2e | done; parts with geometry errors are listed as not in the plan |
| P6-FILE-1 | Strategy stored in the project; schema 6 with migration | Unit tests | done: 5 → 6 adds Intelligent; invalid strategies and layer heights refused |

## Phase 7 — Bambu Studio 3MF export

| ID | Requirement | Acceptance | Status |
|---|---|---|---|
| P7-EXP-1 | Export a native Bambu Studio project: parts from the exact geometry, plates, positions, filaments, printer and process | Real Bambu Studio load + slice | done: A1 0.2, X2D 0.2, X2D 0.4, two-filament plates on A1 and X2D, and a file downloaded in the browser: all load and slice every plate in Bambu Studio 02.09.02.65 (CLI) |
| P7-EXP-2 | Complete, correct project configuration | Compared with Bambu's own merge | done: Bambu's preset files bundled and resolved like Bambu; X2D 453/453 shared keys equal, A1 449 equal plus a documented acceleration difference (I-24) |
| P7-EXP-3 | Per-part settings and height ranges (modifiers) from the print plan | Bambu's re-saved file compared independently | done: settings, ranges and layers on 1.6 / 4.0 / 7.0 mm kept (`bambu_export.py`, 84/84) |
| P7-EXP-4 | Filaments: catalog products with their presets, custom filaments, extruder mapping | Unit + real slicer | done: custom filaments on Bambu's Generic preset with their own values (I-23); manual or Auto For Flush mapping on two-extruder printers; W-22: other vendors' filaments carry their full settings in the slot; 22 sample files opened and sliced by Bambu Studio 02.09 with every setting read back; a material without a general preset is refused, never put on PLA |
| P7-EXP-5 | Plates with more than one filament slice in Bambu Studio | Real slicer | done: shared layer heights on prime tower plates (I-25) and the tower placed clear of parts |
| P7-UI-1 | Export dialog with compatibility report; errors block the export | e2e | done: Export menu → Bambu Studio project; printer, profile, strategy, filaments and plates; errors (no printer, no parts, part off a plate, geometry errors, plan errors) disable the button; built in a worker; the download is checked in the e2e test |
| P7-VAL-1 | Repeatable validation with the installed Bambu Studio | `npm run validate` | done: `tools/bambu/check-export.ts` + `tools/validate/bambu_export.py`, skipped with a message when Bambu Studio is missing |

## Phase 8 — Advanced CAD tools

| ID | Requirement (spec §4.3) | Verification | Status |
|---|---|---|---|
| P8-SK-1 | Parametric 2D sketches: lines, arcs, circles, rectangles, construction geometry, on the current workplane | Unit + e2e | done: `packages/sketch`, sketch editor (Sketch → New sketch) |
| P8-SK-2 | Sketch constraints: coincident, horizontal, vertical, fixed, distance, horizontal/vertical distance, radius, equal, parallel, perpendicular, angle, point on line, point on circle, tangent; editable dimensions; degrees of freedom shown; conflicting constraints refused with a message; redundant ones marked | Unit (solver: exact rectangle, 60° wedge with tangent circle, conflicts, redundancy, drag) + e2e | done |
| P8-SK-3 | Profiles from sketches: closed shapes, holes (even–odd nesting), open paths; branching, overlapping and self-crossing shapes reported | Unit (exact areas of rectangle with hole, slot, nested islands) | done |
| P8-SOL-1 | Extrude (one way or symmetric) with draft angle; revolve about the sketch's vertical axis | Kernel tests vs frustum and Pappus volumes; FreeCAD fixtures | done |
| P8-SOL-2 | Loft through 2–20 closed sections (smooth or ruled) | Kernel tests (cone and square frustum); FreeCAD fixture | done |
| P8-SOL-3 | Sweep a closed profile (with holes) along an open or closed path of lines and arcs | Kernel tests (straight and quarter-arc sweeps, Pappus); FreeCAD fixture | done |
| P8-FT-1 | Fillet and chamfer by edge rule (all, vertical, top, bottom, top and bottom) | Kernel tests (exact removed volumes); FreeCAD fixtures | done |
| P8-FT-2 | Shell: open at the top or bottom, or closed hollow | Kernel tests (exact wall volumes); FreeCAD fixture | done |
| P8-FT-3 | Linear and circular patterns (copies fused) | Kernel tests; FreeCAD fixtures | done |
| P8-FT-4 | Feature history on every object: edit, suppress, reorder, delete, each one undo step; saved in the project (schema 7, migration from 6) | Unit + e2e (incl. save and reopen) | done |
| P8-MS-1 | Advanced measurement: exact volume, area and centre of mass; minimum distance between two objects; face-to-face distance, components and angle with the Measure tool, all from the B-rep | Kernel test + e2e | done |
| P8-VAL-1 | Independent validation of exported Phase 8 geometry | `npm run validate` (FreeCAD) | done: 11 parts × STL and STEP, 22/22 |

Limitations (Phase 8): edges for fillets and chamfers are chosen by rule, not picked one by one (avoids the topological naming problem; I-27); no user variables or formulas between objects yet (dimensions accept arithmetic); no offset or projection of existing geometry into sketches; cross-section views exist for stamps only; sketches solve on the page (measured 13 ms at 250 constraints, 258 ms at the 750-constraint limit); resizing sketch, loft and sweep objects is done in their sketches, not with the resize gizmo.

## Phase 9 — Rendering

| ID | Requirement (spec §6) | Verification | Status |
|---|---|---|---|
| P9-MODE-1 | Performance, High-quality CAD (default) and Photorealistic modes, chosen from the toolbar | e2e | done |
| P9-TESS-1 | Adaptive display tessellation that keeps small features accurate and does not over-mesh large parts; display never used for export | Kernel test: chordal error measured on spheres of 4 and 200 mm | done |
| P9-MAT-1 | Material-specific appearance from the filament (matte, silk, glossy PETG, translucent, metallic, sparkle, carbon, wood) | Unit test on Bambu product names | done |
| P9-PR-1 | Photorealistic: physically based materials, soft shadows, ambient occlusion, environment lighting, configurable background, progressive rendering, image export | e2e: refines to the chosen samples, stops, restarts on camera change, PNG saved at canvas size with the chosen background | done |
| P9-PR-2 | Photorealistic mode does not slow down modelling | Only drawn when chosen; stops when converged | done |
| P9-PERF-1 | 60 FPS navigation; ≥ 30 FPS for moderately complex projects; measured, not assumed | Headed benchmark (TEST_RESULTS Phase 9) | done: 60 FPS up to 200 objects, 55.8 FPS at 500 objects (3.0 M triangles) in quality mode on Intel UHD |

Limitations (Phase 9): no true path tracing (no glass refraction through several surfaces, no colour bleeding between parts); the adaptive resolution only helps on high-DPI screens (the test machine is at 100 %, so it did not trigger there); no level-of-detail switching while orbiting, because 500 objects stayed above 50 FPS; WebGPU not used.

## Phase 10 — Production hardening

| ID | Requirement (spec §19 Phase 10) | Verification | Status |
|---|---|---|---|
| P10-REG-1 | Comprehensive regression testing | Unit, e2e, independent validation, all in one run | done (TEST_RESULTS Phase 10) |
| P10-BR-1 | Browser compatibility testing | e2e suite in Edge, Chrome and WebKit | done for Edge, Chrome, WebKit; Firefox could not be started on the test machine (Windows refused Playwright's Firefox build), so it is untested |
| P10-PERF-1 | Performance profiling | Startup of the production build, frame rates, photorealistic sampling, memory | done |
| P10-MEM-1 | Memory leak detection | `hardening.spec.ts`: GPU buffers, textures, shaders, JS heap and WASM heap over 6 rounds | done |
| P10-REC-1 | Error recovery testing | Kernel crash, broken/future/foreign project files, corrupt autosave, crashed tab with reload | done; kernel crashes now recover automatically, and a reload keeps its own design when another tab crashed (bug fixed) |
| P10-SEC-1 | Security review | `docs/SECURITY_REVIEW.md` | done (self-review) |
| P10-A11Y-1 | Accessibility improvements | axe-core WCAG 2.1 A/AA on the main screen, menus and 8 dialogs | done: contrast, roles and dialog focus fixed; no violations remain in the scanned states |
| P10-EXP-1 | Export compatibility testing | `npm run validate`: STL/STEP in FreeCAD and trimesh, 3MF in Bambu Studio | done |
| P10-DOC-1 | Documentation | README, DEPLOYMENT, SECURITY_REVIEW, RELEASE_CHECKLIST, TEST_PLAN | done |
| P10-DEP-1 | Deployment automation | GitHub Actions CI; production smoke test | done: CI on every push; deploying to a host stays a manual, owner-approved step |
| P10-LINT-1 | Lint with module boundaries (ARCHITECTURE §3 says they are enforced) | `npm run lint` | done |

## 1.1 (owner feedback on 1.0, 2026-12-10)
| ID | Requirement | Verification | Status |
|---|---|---|---|
| R11-UI-1 | Polished, modern UI; no icons over text | Screenshots at 1440 and 800 px wide; e2e suite | done: new header, tool rail, create panel and styles (self-reviewed in the browser; no independent design review) |
| R11-PNG-1 | A custom PNG converts to a cookie cutter, easy to find | e2e (import, studio dough stamp) | done: Create panel, header "From picture", Studio; picture import can also make a stamp alone |
| R11-PERF-1 | No 60 s timeouts on text stamps with follow-the-design backings; recover without a reload | Unit test (thin zigzag), e2e (stalled worker) | done |
| R11-ARR-1 | Parts that grow do not overlap their neighbours on the plate | Unit tests (makeRoom), e2e (backing shape change) | done |
| R11-COOKIE-1 | Cookie preview, excluded from export | e2e: shown, not a node, export unchanged | done (display only) |
| R11-REC-1 | Follow-the-design backings make room for the handle socket | Unit tests (pad, C-shaped design) | done |
| R11-V3-1 | Stamp socket and handle from the owner's V3 3MF | Unit tests, FreeCAD sections, Bambu slice | done; no physical print |
| R111-PERF-1 | Name and text stamps never hit the geometry time limit; thickening script text is reasonably quick | Unit test (lazy exact solid, same volume and rotated bounds); browser timing | done |
| R111-PNG-1 | Picture tracing keeps line art and inner lines of coloured fills (horns, hooves) | Unit tests (synthetic layered image); owner's goat picture in the browser | done |
| R111-ARR-1 | New sets are placed on the plate automatically | Unit tests (placeParts); e2e | done |
| R111-COOKIE-1 | Cookie preview on by default, inside the plate, imprint clearly darker than the dough | Browser check; e2e | done (display only) |
| R111-UI-1 | Actions reachable without scrolling; more modern look | Screenshots; e2e | done: sticky dialog actions, create options first, folding inspector sections, object list always visible (self-reviewed) |
| R11-STUDIO-1 | Cookie Cutter Studio features like the owner's reference tool (shapes, sliders with hints, preview, size summary), own design | e2e (heart with non-default sizes; cutter only; dough stamp) | done |

## Later phases (summary; detailed when each phase starts)

| Phase | Scope (spec section) |
|---|---|
| 2 | PNG/SVG import, background removal, vectorisation, smoothing, holes, feature-width analysis, intelligent thickening, repair (§7, §8.3) |
| 3 | Debossing/embossing stamps, taper, root fillets, backings, silhouette cutter, handle, recess + placement, cross-sections, FreeCAD validation (§8–11) |
| 4 | Fonts (Bút Lụa default after licence check), shaping, Vietnamese, physical sizing, curved text, backing shapes, auto/manual fit (§12–13) |
| 5 | Bambu printer + filament catalogs, printer manager, plates, arrangement (§14) |
| 6 | Semantic classification, print-quality regions, strategies, mixed nozzle where supported (§15) |
| 7 | Bambu Studio 3MF export, validated by real Bambu Studio loading + slicing (§16) |
| 8 | Sketches, constraints, fillets/chamfers, shell, sweep, loft, patterns, history (§4.3) |
| 9 | Rendering: adaptive tessellation, photoreal, progressive (§6) |
| 10 | Hardening, browser matrix, a11y, security review, deployment (§19) |

## Interpretations (documented per spec §20)

| # | Topic | Interpretation |
|---|---|---|
| I-1 | Cutter "2 mm additional width" | 2 mm total = 1 mm offset per side. Configurable. |
| I-2 | Cutter lower lip | 3 mm axial lip/transition, 4 mm outward extension beyond main wall. Independently configurable. |
| I-3 | Taper reference face | Debossing: authored artwork = top face; base is offset outward by h·tanθ. |
| I-4 | Nominal footprint | 65 mm on the backing outline's longest side; overrides reported, never silent. |
| I-5 | Mixed nozzle on X2D | Not supported by Bambu Studio 02.09 per Bambu forum (staff say "coming"). Fallback: per-object nozzle/filament assignment or separate plates; re-verify at Phase 6/7 against the installed Studio. |
| I-6 | Placeholder workspaces | Workspaces are hidden until functional (spec §5 "all visible controls must be functional"). |
| I-7 | Rotation storage | Euler XYZ degrees (exact numeric entry); quaternions used internally for composition. |
| I-8 | Embossing floor fillet | The engraving floor is the exact artwork; the floor fillet (up to 0.6 mm) is centred on the artwork line and the wall then rises at the draft angle. |
| I-9 | Cutter outer contour in tight inside corners | The outer taper is the closing of the edge contour by the taper travel, so in inside corners tighter than that the blade top is thicker than 1.0 mm. The inner wall and clearance are never changed. Reported to the user. |
| I-10 | Cutter lip transition | 1.5 mm flange plus a 1.5 mm fillet up to the 3.0 mm lip height (both configurable). |
| I-11 | Handle body | Stem Ø10 × 10, 45° flare, grip Ø24 × 8, 3 mm top round; all editable. Prints base down, no supports. |
| I-12 | Mirroring | Stamps are mirrored by default so the imprint reads the right way round; can be turned off. |
| I-13 | Cutter for designs with holes | The silhouette cutter follows the outer outline only; inner cutters for holes are not made yet (reported). |
| I-14 | Minimum stroke for text | Thin strokes are warned about and a larger capital height is offered; automatic thickening is opt-in for text, because on script faces such as Bút Lụa it reaches 1 mm only by filling the letters in (rule 7: never destroy artwork). |
| I-15 | Text in projects | Projects store the text settings and the generated outlines, so they open and build without the font; editing the text needs the font (a missing user font is reported). |
| I-16 | Resizing text and shaped stamps | Text is sized by its capital height (the resize gizmo explains this). On a shaped backing the gizmo sets the backing's manual size; the design keeps its size. |
| I-17 | Printer of a new project | New projects start with the printer, nozzle and plate chosen last on this device (kept in the browser, 2026-12-23). Until one is chosen, with the priority setup (Bambu Lab A1, 0.2 mm stainless nozzle, Textured PEI). Projects from before schema 5 have no printer until one is chosen, so nothing about them changes on opening. |
| I-18 | Extruders a part may use | Single-nozzle printers: the one nozzle. A filament fixed to a nozzle: that nozzle's reach. "Any nozzle" with several filaments on the plate: the area both nozzles reach; with one filament, the nozzle that reaches the most. Arrangement keeps parts inside that area. |
| I-19 | Precision presets | Precision regions use Bambu's own "High Quality" preset for the nozzle (its layer height, speeds and line widths) rather than invented values; the structural preset is the coarsest non-HQ preset with layers up to 0.6 × nozzle. |
| I-20 | Video recommendations | Gap closing radius 0.01 mm only on parts with fine detail; resolution 0.004 mm only in Maximum Detail because it enlarges G-code; arc fitting left to Bambu's printer presets. |
| I-21 | Strategy scope | One strategy per project (not per plate); the Phase 7 export writes the plan into the Bambu project. |
| I-22 | Project without filaments | Exported with Bambu PLA Basic (Jade White) for the printer, with a warning, rather than refused. |
| I-23 | Custom filaments in Bambu projects | Based on Bambu's Generic preset for the same material and printer; refused when Bambu has none (W-22; before, TPU, ABS and ASA fell back to Generic PLA), with the filament's own vendor, type, density, flow, nozzle temperature range (printing at its middle, rounded to 5 °C) and bed temperature on every plate type. |
| I-24 | A1 acceleration limits | Bambu Studio's CLI lowers the A1's X/Y and travel acceleration limits to 6000 when it builds a project from loose preset files; the export keeps the preset values (12000 / 12000 / 9000), which Bambu Studio keeps when it opens the file. |
| I-25 | Prime tower plates | When a plate uses more than one filament, all its parts share one set of height ranges built from every part's boundaries (Bambu requires equal layer heights there). Each part keeps its critical heights; parts may get finer layers where a neighbour needs them. Putting parts with different filaments on separate plates avoids this. |
| I-26 | Thumbnails | Not written; Bambu Studio shows the preview after slicing. |
| I-27 | Edge selection for fillets and chamfers | Chosen by rule (all, vertical, top, bottom, both) in the object's own frame, so a feature keeps applying when earlier steps change. Picking individual edges is not offered because edge identities change when the model is rebuilt. |
| I-28 | Draft reference | The sketch plane is the neutral plane: positive draft narrows the solid above it (and widens it below for a symmetric extrusion). Holes widen as the outline narrows. |
| I-29 | Sweep placement | The path is drawn seen from the front (local XZ). The profile's origin is put on the path's first point, square to the path, with the profile's y along +Y. |
| I-31 | Photorealistic rendering | Progressive accumulation of rasterised samples (jittered camera, soft key light, shadowed sky directions for ambient occlusion, environment reflections) rather than path tracing: it runs on the same WebGL 2 path as the CAD view, needs no extra dependency and converges in seconds on integrated graphics. |
| I-32 | Filament appearance | The finish comes from the filament's product name (for example "Silk", "Matte", "Translucent"); custom filaments are standard unless their name says otherwise. Visual only, never used for printing. |
| I-30 | Features on cookie-set parts | Allowed. A shell or a vertical pattern on a stamp, cutter or handle makes its print plan use structural settings with a note, because its height profile no longer matches the part's settings. |

## Out of scope until explicitly scheduled
Direct printer communication (spec §16.3, "later"), cloud sync, collaboration.

## Charm P1 geometry update (2026-12-12)

Track the December assignment separately in [CHARM_TRACE.md](CHARM_TRACE.md). Historical phase passes do not cover P1.

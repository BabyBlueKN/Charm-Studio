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
| P1-EXP-2 | STEP export from exact B-rep | Re-import STEP into an independent tool; compare bbox/volume | blocked: STEP is written (AP214, mm; e2e checks header and units) but has not been re-imported in an independent tool because FreeCAD is not installed |
| P1-PLATE-1 | Drop to build plate | min Z = 0 exactly after action | done: unit test (min Z = 0 exactly) |
| P1-MEAS-1 | Selection dimensions in status bar from exact bbox | Matches kernel bbox | done: readout comes from exact B-rep bounds; e2e checks the measured size |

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

## Out of scope until explicitly scheduled
Direct printer communication (spec §16.3, "later"), cloud sync, collaboration.

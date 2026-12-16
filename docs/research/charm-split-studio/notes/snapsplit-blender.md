# SnapSplit (Blender add-on, betakontext): source analysis

Source: `github.com/Betakontext/snapsplit`, commit `d963cf6013edb053677f5581091e1538b31e924d` (2026-11-19), version 0.2.1. Paths are relative to `snapsplit/` in the clone. The code was read, never run. No Blender test was made.

Tags: **[CODE]** read in source at file:line. **[DOC]** stated by README, a store page or Blender docs. **[INFERRED]** deduced, mostly from known Blender behaviour. **[UNVERIFIED]** could not be checked. **[CALC]** arithmetic from an independent model I wrote, not add-on code (a throwaway script, not kept).

## 0. Summary

- Every cut is a flat plane. Planar Split makes N-1 evenly spaced world-axis planes. "Freehand Cut" fits one straight plane to the stroke. There is no curved, ribbon or surface cut. [CODE][DOC]
- Cuts use BMesh `bisect_plane` plus cap filling. Booleans are used only for connectors. [CODE]
- Connectors are fused destructively into the meshes. No connector record is stored, so there is nothing to edit later. [CODE]
- Placement has no containment, edge-distance or wall-thickness check. The code prints this itself at `ops_connectors.py:594`. [CODE]
- The best engineering is in `ops_freehand.py`: section-loop extraction, nesting into material regions, cap verification by area and edge incidence, transactional publish with rollback. It is a useful specification for our own implementation.
- The licence (GPL-3.0-or-later) can be combined with an AGPL-3.0-only app, but a port stays GPL-covered. All the reusable pieces are textbook algorithms, so independent reimplementation is cheaper and cleaner.

## 1. Architecture

| Module | Lines | Role |
|---|---:|---|
| `__init__.py` | 154 | Registration with rollback, translation registration. Never imports `contact_geometry`, `seam_data` or `seam_migration` directly; they load through the operators |
| `profiles.py` | 683 | `MATERIAL_PROFILES`, `SnapSplitProps` (all settings, on `Scene.snapsplit`, :675), update callbacks |
| `ops_split.py` | 2493 | Planar split, capping, plane preview, adjust modal, hollow preparation |
| `ops_freehand.py` | 2460 | Stroke to plane, section preview, local separation, caps, publish |
| `ops_connectors.py` | 4185 | Connector geometry, placement, booleans, live preview, click modal |
| `contact_geometry.py` | 306 | Finds the dominant coplanar contact between two meshes (new in 0.2.1) |
| `seam_data.py` / `seam_migration.py` | 773 / 471 | JSON seam records on objects, transfer on re-cut |
| `ops_align.py` | 646 | Face picking and face-to-face alignment |
| `utils.py`, `ui.py`, `prefs.py`, `localization.py` | 387 / 558 / 59 / 3069 | Units, modifier apply, X-ray; panel; preferences; translations |

Operators [CODE]: `snapsplit.adjust_split_axis` (`ops_split.py:1196`), `planar_split` (:1859), `cap_open_seams_now` (:2127), `freehand_cut` (`ops_freehand.py:1401`), `place_connectors_click` (`ops_connectors.py:3484`), `add_connectors` (:4130), `pick_face_a` / `pick_face_b` / `align_faces` / `clear_picks` (`ops_align.py:339, 392, 495, 589`).

State [CODE]:
- Settings: one scene-level `PropertyGroup`, saved in the .blend. There are no per-seam or per-connector settings.
- Face picks: `WindowManager.snapsplit_picks` (`ops_align.py:637`).
- Freehand seams: JSON strings in object custom properties (section 4).
- Align result: four custom properties on the moved object (`ops_align.py:566-569`).
- Planar Split writes no seam metadata at all.

Planar Split, click to result (`ops_split.py:1865-2028`) [CODE]: active object -> `robust_prepare_hollow` (may mutate the source) -> bake rotation and scale into the source mesh -> compute planes from the world bounding box -> sequential bisect -> cap every part -> move parts to `SnapSplit_Parts/<name>_<timestamp>` -> move intermediates and source to hidden `SnapSplit_Helpers`.

Freehand, click to result [CODE]: stroke -> 2D PCA line -> plane -> bisected BMesh plus section loops as preview -> Enter -> partition faces -> build and cap meshes -> write and migrate seam metadata -> publish, hide the source. Any failure rolls everything back (`ops_freehand.py:1362-1394`).

`BACKUP_DIR/` is the state just before commit `64327a9` (2026-11-18, "Fixed Connector building after multiple cuts"). What changed since [CODE]:
- Pair resolution was replaced by `contact_geometry.py`. The older Freehand-metadata path, Align-metadata path, bounding-box contact path and split-axis fallback are no longer used for placement.
- "Rotation around center" was added, and offset/rotation now apply to all connector types.
- Seam migration now retires modified seams instead of rejecting the cut.

## 2. Splitting algorithms

### 2.1 Planar Split
- Plane positions: `min + i/N * length + offset`, clamped to the bounding box (`create_cut_data_with_offset`, `ops_split.py:862-881`). World X, Y or Z only, 2 to 64 parts (`profiles.py:241-248`). One offset shifts all planes together. No per-plane edit, no angle, no printer-bed input. [CODE]
- Cut: `split_mesh_bmesh_into_two` (:1071-1137). The whole mesh is loaded twice and `bisect_plane` runs with `clear_outer` / `clear_inner`. No boolean, no slab cutter. [CODE]
- Degeneracy guard: the plane is nudged by `1e-5 * diagonal` along its normal to avoid passing exactly through vertices (:1091-1094). The same nudge is used for both halves. [CODE]
- Multiple cuts: each plane is applied to **every** current part (:1149-1171), including parts it does not touch. Empty halves are dropped only at the very end (:1188). See limitation L1. [CODE]
- `_cap_single_object_simple_fill` (:1370) is dead code. [CODE]

### 2.2 Capping (`cap_single_object_hollow_style`, `ops_split.py:1389-1763`) [CODE]
1. Merge boundary vertices within `3e-6 * diagonal`.
2. Stitch mutually nearest dangling endpoints if the gap is at most half the shortest boundary edge (:1466-1525).
3. Split all boundary edges into closed cycles and open chains (:1532-1623). Open chains stay open.
4. Keep cycles whose spread along the split axis is at most `8e-6 * diagonal`. Others are skipped as pre-existing openings.
5. Bucket loops per plane (`5e-6 * diagonal`), then nest by 2D containment: even depth = outer, odd = hole (`_group_loops_by_nesting`, :941-981).
6. Fill. Single loop: n-gon via `contextual_create`, then `triangle_fill`, **unverified** (:1035-1068). Outer plus holes: three `triangle_fill` variants, accepted if the area is within 2 % of the expected ring area, then `bridge_loops` when there is exactly one hole (:984-1033).
7. Recalculate normals.

"Cap seams now" (:2127-2450) is a weaker manual path. It pairs loops by descending perimeter (largest with second largest, third with fourth, :2379-2393), not by containment. It can bridge two unrelated islands on one plane. [CODE for the pairing, INFERRED for the result]

### 2.3 Freehand Cut
- **It is a plane.** `_fit_line` reduces the stroke to its dominant 2D PCA axis (`ops_freehand.py:135-174`). The plane contains the two view rays through the ends of that line (:1857-1872). Shift on release snaps the normal to a world axis (:1887-1895). README: "It does not create an arbitrary curved cutting path." [CODE][DOC]
- "Local" means only the section regions touched by the stroke are separated. Brush tolerance is 10 px; at most 200 samples at 6 px spacing (:50-53). Each sample selects the nearest loop, then the selection expands to the complete material region with its holes (:1951-1992, :673-681). [CODE]
- Section extraction (`_extract_sections`, :241-401): bisect without deleting, accept edges with exactly two faces that reach both sides, and order them into simple loops. Tolerance is `1e-7 * diagonal`; the plane is offset by 4x that (:1916-1922). [CODE]
- Partition (`_section_partitions`, :735-898): flood fill that does not cross the selected section edges, union-find to join outer and cavity walls, winding check that holes run opposite to the outer loop, proof that both sides are separate. [CODE]
- Caps (`_fill_section_caps`, :901-1049): `triangle_fill`, then checks for triangle containment (centre and edge midpoints), area within `1e-5` relative, exact edge incidence, no non-manifold edge anywhere, and one connected shell per part. The best validation in the add-on. [CODE]
- The source mesh is hashed with SHA-256 and re-checked before commit (:68-86, :1635-1642). [CODE]

### 2.4 Hollow and shell handling
- `robust_prepare_hollow` (`ops_split.py:827-856`) applies Solidify modifiers and node modifiers whose name contains "hollow", "print3d" or "print 3d" (:654-663). Otherwise it searches for a "paired" inner or outer object by name and joins it in (:687-705). See L6. [CODE]
- No wall-thickness computation and no hollowing feature. [CODE]

### 2.5 Boolean solvers (connectors only)
- Always `EXACT` when available, else `FAST`, else `FLOAT` (`ops_connectors.py:1216-1230`). `use_self`, `use_hole_tolerant` and the `MANIFOLD` solver are never used. [CODE]
- Retry exists **only for Custom connectors**: if the result has no polygons or its bounding-box volume falls below 50 %, restore the mesh and retry with `FAST` (:1378-1526). Pins, tenons, dovetails and snap spheres have no result check at all. [CODE]
- Blender 5.0 renamed `FAST` to `FLOAT` (API docs for 4.5 vs 5.0 [DOC]). The retry sets `'FAST'` inside `try/except: pass` (:1446-1449, :1500-1503), so on Blender 5.x it most likely re-runs the default `EXACT`. [INFERRED]

### 2.6 Validity and repair
- `mesh.validate()` and normal recalculation only. Planar Split has no manifold check before or after. Freehand rejects any non-manifold input (`ops_freehand.py:1153-1156`). There is no repair feature. [CODE]

## 3. Connectors

### 3.1 Types and defaults (`profiles.py:214-660`) [CODE]

| Type | Builder (`ops_connectors.py`) | Defaults |
|---|---|---|
| Cylinder pin | `create_cyl_pin` :826 | diameter 5.0, length 8.0, 32 segments, chamfer 0.3 mm |
| Rectangular tenon | `create_rect_tenon_quader` :858 | 6.0 x 6.0 (square only), depth 8.0, chamfer 0.3 |
| Dovetail | `create_dovetail_box_uvn` :1023 | width 6.0, length 6.0, depth 8.0, signed taper **0 %**, span axis AUTO |
| Snap pin / tenon / dovetail | base type plus sphere ring :1553, :1603, :1652 | **2 spheres in total**, diameter 2.0, protrusion 1.0 |
| Custom mesh | `create_custom_connector_instance` :879 | 6.0 x 6.0 x 8.0, span NONE, spheres off |

Shared: 3 per seam, 2 rows (grid), margin 10 %, insert depth 50 %, offsets and rotations 0, hard-side cut off, swap off.

Geometry details [CODE]:
- The pin "chamfer" is not a chamfer. The cylinder has only two rings; the top ring is shrunk and lowered (:842-850), so the whole pin becomes a cone. With defaults the radius runs from 2.5 to 2.2 mm over 7.7 mm. [CALC]
- The default dovetail is a plain rectangular bar: `dovetail_taper_pct` (25 %) is declared in `profiles.py:495` but used nowhere, and the signed taper that is used defaults to 0.
- The taper tooltip is reversed: UI text says positive widens (`profiles.py:561`); the code narrows the tip for positive values (`ops_connectors.py:1029, 1042`).
- Snap spheres sit on a solid pin, centred on its surface by default. There is no slot or flexing arm. With PLA the interference is about 0.8 mm per sphere (1.0 protrusion minus 0.2 clearance). [CALC] Whether it snaps or breaks is untested. [UNVERIFIED]

### 3.2 Tolerance model

| Profile (`profiles.py:41-48`) | mm per side |
|---|---:|
| PLA | 0.20 |
| PETG | 0.30 |
| ABS | 0.25 |
| ASA | 0.25 |
| TPU | 0.35 |
| SLA | 0.10 |

- Override above 0 replaces the profile; 0 means "use profile" (:514-525). Zero clearance cannot be requested. [CODE]
- All clearance goes to the socket; the pin stays nominal. [CODE]
- Pin socket: `diameter + 2 * tol` (:2132, :2826). Tenon: in-plane scale equal to `tol` per side (:2188, :2867). [CODE]
- **Dovetail and Custom get more than stated.** The socket is first enlarged by a fixed 0.5 mm per side (`_DOVETAIL_SOCKET_SIDE_OVERSHOOT_MM`, :1916, :1919-1930), then scaled for tolerance (:2588-2606, :2958-2965). With PLA and the 6 mm default width, the real clearance is **0.73 mm per side for dovetails and 0.70 mm for Custom**, not 0.20. [CODE][CALC]
- Dovetail tolerance is a uniform scale based on the smaller side, so the longer side gets more. A 6 x 20 mm dovetail with span NONE gets 1.2 mm per side along its length. [CALC]
- **No axial clearance.** Sockets use the same depth as the connector (`sz = 1.0`, :2190, :2590, :2962; pin socket has the same length, :2133). Tenon, dovetail and Custom tips touch the socket floor exactly. Pins get a gap only because the "chamfer" shortens them by 0.3 mm. [CODE]

### 3.3 Finding the seam
`resolve_current_contact` (`contact_geometry.py:151-306`) [CODE]:
- Compares every triangle of part P with every triangle of part Q: normals opposite within `1e-6`, boxes overlapping, both planes within 0.05 mm (`SEAM_CONTACT_TOL_MM`, `ops_connectors.py:477`).
- Clips the triangle pairs in 2D, groups the overlap area by plane, and returns only the largest plane.
- The in-plane direction is the **longest edge of the largest overlapping triangle** (:184-192, :274).
- The part on the positive side of the dominant axis gets the socket; Swap reverses it.
- Uncapped parts have no coplanar faces, so no seam is found.

### 3.4 Distribution
- Every resolved pair now carries an explicit plane, so `distribute_points_on_plane` (`ops_connectors.py:774-819`) is always used. The box-based line and grid functions (:674, :727) are unreachable in normal use. [CODE]
- The patch is the bounding rectangle of all vertices near the plane, in the frame above (`_slanted_contact_patch`, :368-411). It is not the cap polygon. Holes, concavities and gaps between islands are ignored. [CODE]
- LINE runs along the longer side of the rectangle through its middle. GRID is columns x rows. Margin is a percentage of the extent, not a distance in mm. [CODE]
- **No check that a point lies on material, no edge distance, no wall depth, no connector-to-connector collision.** [CODE]
- If either part still has a modifier, the patch is unavailable and all N connectors stack at one point (:255-259, :783-786). [CODE]

### 3.5 Click placement
Mouse ray meets the infinite seam plane (:4038-4075), so a click beside the part is accepted. Each click immediately runs the booleans. `S` swaps roles; Esc or right-click ends. [CODE]

### 3.6 Applying
- Insert depth: the base starts `embed * length` behind the seam in the pin part (:2108, :2800). Union into part B, then difference from part A, one connector at a time. [CODE]
- Cost: 2 full-mesh booleans per connector, plus 2 per snap sphere. A default snap pin needs 6. Cutters are never merged first. [CODE]
- Span AUTO / X / Y / Z makes the dovetail `2 * extent + 20 mm` long (:2412-2427) and trims it by intersecting with A union B (:2001-2086). [CODE]

## 4. Seam data and editability

- Keys on the object: `snapsplit_seam_object_id`, `snapsplit_seam_data` (`seam_data.py:36-37`), `snapsplit_seam_archive` (`seam_migration.py:42`), `snapsplit_contact_history` (:167). Schema version 1. [CODE]
- Each record holds seam id, partner id, side, plane point, normal, tangent, outer loop, holes, capped flag and tolerance, in local coordinates (`seam_data.py:147-164`). [CODE]
- **The records no longer drive connectors.** `resolve_freehand_plane` is reached only from `diagnose_selected_freehand_pair` (`ops_connectors.py:568`), which no operator or button calls. The Align properties are likewise written but not used for placement. README 0.2.0 still advertises "validated connector handling". [CODE][DOC]
- Migration on re-cut: if an old cap survives unchanged on exactly one new part, the seam moves there (`TRANSFERRED`); otherwise it is retired and kept in history (`seam_migration.py:248-351`). Full rollback on error (:423-466). [CODE]
- Nothing stores connector type, size or position. Changing a connector means Undo, or starting again from the hidden source. [CODE]
- Undo: split, batch connectors and align are registered for undo. The click tool only ever returns `CANCELLED` (:3887-3889), and Blender does not add an undo step for that, so placed connectors probably have no undo step of their own. [CODE for the return value, INFERRED for undo]
- The Freehand source stays unchanged and hidden. The Planar Split source is kept but **modified**: rotation and scale baked, parent cleared, hollow modifiers applied (`ops_split.py:1796-1842`, :834). [CODE]

## 5. Alignment and print helpers

- Pick face A (target) and face B (moving); B is moved rigidly so normals oppose and face centres meet (`ops_align.py:501-582`). The tangent is the sum of normalised edge directions (:87-108); for a closed polygon these nearly cancel, so the roll angle may be arbitrary. [CODE for the method, INFERRED for the effect]
- It uses a single polygon's centre. On a triangulated mesh that is one triangle, not the whole flat face. [CODE]
- There is no bed fitting, orientation, lay-flat, packing, part numbering, export or exploded view. [CODE]

## 6. UI and interaction

- One N-panel tab: Segmentation, Connections, Tolerance, Alignment, each with a "More..." foldout (`ui.py:97-546`). [CODE]
- Planar preview: translucent orange planes. Adjust modal: vertical mouse, wheel or arrows; LMB or Enter confirms; Esc exits (`ops_split.py:1296-1364`). Esc does **not** restore the old offset: no original value is saved. [CODE]
- Freehand preview: orange selected, grey unselected, red invalid loops; LMB redraws, navigation passes through, Enter cuts (`ops_freehand.py:57-59`, :2229-2438). [CODE]
- Connector live preview: wireframes, capped at 200 objects (`ops_connectors.py:131`). It shows neither sockets, clearance, span stretching nor trimming (:3139-3150). [CODE]
- Most connector warnings go only to the system console: `report_user(None, ...)` cannot reach the UI (`utils.py:239-244`; 26 matching lines across the modules). [CODE]
- Languages: 20 locale blocks in `localization.py`. README and Gumroad claim Bengali, but there is no Bengali block. Ukrainian and Turkish blocks are much shorter than the rest. No Freehand string is translated. [CODE]

## 7. Limitations and bugs

Confirmed in code (none reproduced in Blender):

| # | Finding | Evidence |
|---|---|---|
| L1 | **Object count doubles with every cut.** Empty halves are carried forward. 8 parts create 254 objects, 12 parts 4,094, 20 parts over a million. The UI allows 64. Leftovers go to the hidden Helpers collection and bloat the file. | `ops_split.py:1149-1173`, :1188, :1957-1993 [CODE][CALC] |
| L2 | **Seam search is O(T1 x T2) in Python** with no spatial index. Two 100k-triangle parts mean 10^10 pair tests. It also runs on each live-preview refresh. | `contact_geometry.py:181-203`; `ops_connectors.py:3172` [CODE]; unusable on dense meshes [INFERRED] |
| L3 | **Connector direction follows triangulation.** On a rectangular cap the longest triangle edge is the diagonal, so tenons are rotated (45 degrees on a square) and GRID uses a rotated rectangle. Default 3 x 2 grid: 4 of 6 points fall outside a 40 x 40 cap and 6 of 6 outside a 60 x 40 cap. The LINE points stayed inside. Assumes a plain quad cap. | `contact_geometry.py:184-192`; `ops_connectors.py:788-810` [CODE][CALC] |
| L4 | No material, edge or wall check. Pins can land in a cavity, in air or through a thin wall. | section 3.4; `ops_connectors.py:594` |
| L5 | Success is not verified. "N connectors created" counts attempts, even if a boolean failed. | :2831, :2875, :4159 |
| L6 | **Name heuristics touch unrelated objects.** A mesh whose name contains the source name, at the same location and with a different size, is joined into the source and removed. Any mesh whose name starts with the source name is moved to hidden Helpers. Imports with names like `mesh` and `mesh.001` at the origin are at risk. | `ops_split.py:687-705`, :783, :1958-1993 |
| L7 | Planar Split drops other modifiers (Mirror, Subdivision, Boolean): it reads the base mesh into new objects. Planes still come from the modified bounding box. | :1099, :1116-1126, :75 |
| L8 | Planar parts lose material slots: new meshes are created without copying materials. Freehand copies the source mesh and keeps them. | `ops_split.py:1116-1125`; `ops_freehand.py:1236` |
| L9 | Units: only Metric + Millimeters + scale 1.0 is treated as 1 unit = 1 mm; everything else is 1 unit = 1 m, ignoring `scale_length`. The common 0.001-scale setup gives connectors 1000x too small. Issue #23 (1000x too big in millimetre scenes) was closed with a workaround (use adaptive or metre units) and a promised fix; this condition has not changed since February 2026. | `utils.py:67-94` |
| L10 | Freehand rejects any open or non-manifold edge anywhere, and any separate shell the stroke does not cut. | `ops_freehand.py:1153-1156`, :862-870 |
| L11 | Freehand refuses objects moved by Align Faces: their `snapsplit_seam_*` properties count as "legacy metadata". | `ops_freehand.py:1656-1666`; `ops_align.py:566-569` |
| L12 | Deleting or duplicating a Freehand part blocks later Freehand cuts on its partner, because the partner id must match exactly one object. | `seam_migration.py:77-90`; `seam_data.py:275-284` |
| L13 | Section self-intersection tests are quadratic in contour edges and repeated for preview, partition, seams and caps. | `ops_freehand.py:560-611` |
| L14 | Preferences "Default Profile" and "Create export collection" do nothing. README admits incomplete integration. | `prefs.py:32-47` |

Inferred, not tested:
- **Non-manifold AI meshes:** Planar Split will cut them, but open chains stay uncapped (logged to console only) and it still reports "N parts created". `EXACT` without `use_self` is likely to misbehave on self-intersecting parts.
- **Overlapping shells:** contours are nested, not unioned, so overlapping bodies give overlapping caps.
- **UVs and vertex colours:** no code handles them. Bisect normally interpolates existing layers, so walls should survive. Cap and connector faces get no meaningful UV or colour.
- **Multi-body input:** Planar Split leaves several bodies in one object per slab and does not separate loose parts.

## 8. Licensing

- Manifest: `SPDX:GPL-3.0-or-later` (`blender_manifest.toml`). README and the Blender Extensions listing say the same. [CODE][DOC]
- `LICENCE.txt`: GPL version 3, identical to GitHub's reference text apart from whitespace (compared with `diff -w`). [CODE]
- Headers: all 13 Python files carry "Copyright (C) 2026 Christoph Medicus" and "either version 3 ... or any later version". None missing. [CODE]
- Author: Christoph Medicus, also publishing as Betakontext, Berlin, dev@betakontext.de. The git history contains only this identity, in three spellings. [CODE][DOC]
- README: "developed with AI assistance". The extent is unknown; worth flagging for provenance. [DOC]
- Bundled assets: none in the current tree; README images are hosted on dev.betakontext.de. Older history contains `Test.blend`, `Test02.blend` and zips. [CODE]
- Third-party imports: only Blender modules (`bpy`, `bmesh`, `mathutils`, `gpu`, `bpy_extras`, `gpu_extras`), Blender's bundled `numpy`, and the standard library. [CODE]
- **Why GitHub shows no licence:** the only licence files are `snapsplit/LICENCE.txt` and `BACKUP_DIR/LICENCE.txt`; there is none at the root. GitHub's licence API returns 404. That it checks only the root is general knowledge. [CODE][INFERRED]
- Stores: Gumroad is the repo homepage, $14 minimum, $20 suggested. Superhive: $20, labelled GPL. Blender Extensions: free, version 0.2.1, 3,079 downloads when checked. README links Gumroad as "Support". [DOC]
- Discrepancy: the Gumroad page does not mention GPL and says "Lifetime license for the purchased version". The public source is unambiguous, but the page is inconsistent with it. [DOC]

Meaning for Charm Studio (engineering reading, not legal advice):
- GPLv3 section 13 and AGPLv3 section 13 allow combining the two. A TypeScript port of this code would be a derivative work: keep the notices, mark changes, and that part stays under the GPL.
- It could not later be offered under a proprietary or dual licence without the author's permission.
- Algorithms and ideas are free to reimplement. Do so from this description or from textbooks, not by translating the Python.

## 9. Blender dependence and reuse value

| Function / algorithm | file:line | Blender dependent? | Reimplement? | Notes |
|---|---|---|---|---|
| Even plane positions | `ops_split.py:862` | Bounding box only | Yes, trivial | Better: bed-size driven, per-plane edit |
| Plane bisect | `ops_split.py:1071`, `ops_freehand.py:241` | Yes (`bisect_plane`) | No | Use our own kernel or a manifold library |
| Boundary to loops and chains | `ops_split.py:1532`, `ops_freehand.py:437` | Data structure only | Yes | Standard graph walk |
| Loop nesting (outer / holes) | `ops_split.py:941`, `ops_freehand.py:534` | Maths portable | **Yes** | Freehand version is stricter; add a sweep or grid for speed |
| Cap fill | `ops_split.py:984`, `ops_freehand.py:901` | Yes (`triangle_fill`) | Yes, with a polygon triangulator | **Copy the idea of the checks**: area, containment, edge incidence |
| Stroke to line (PCA) | `ops_freehand.py:93, 135` | `Vector` only | Yes | Textbook |
| Stroke to plane | `ops_freehand.py:1857` | View rays | Yes | Easy with Three.js camera rays |
| Local separation | `ops_freehand.py:735` | Mesh adjacency | **Yes** | Flood fill plus union-find; the most valuable idea here |
| Transactional publish / rollback | `ops_freehand.py:1263` | Yes | Concept only | Fits a command / undo model |
| Coplanar contact | `contact_geometry.py:31-306` | Mostly pure maths | Idea only | Needs a BVH; unnecessary if we keep the cut plane |
| Point distribution | `ops_connectors.py:774` | `Vector` only | No | Place inside an inset cap polygon instead |
| Layout rotation | `ops_connectors.py:1800` | `Vector` / `Matrix` only | Yes, trivial | |
| Connector solids | `ops_connectors.py:826-1079` | Yes | No | OpenCASCADE gives real chamfers and tapers |
| Socket clearance | `ops_connectors.py:2132, 2588` | Formula | No | Use true offsets plus axial clearance |
| Material table | `profiles.py:41` | No | Choose our own values | Uncalibrated starting points per README |
| Boolean safety check | `ops_connectors.py:1321-1526` | Yes | Concept only | Use real volume and manifold checks, not box volume |
| Seam record schema | `seam_data.py:84` | No (JSON) | **Yes, as inspiration** | Store connector parameters too |
| Face-to-face align | `ops_align.py:66, 501` | Light | Yes | Use the whole planar region |
| UI, X-ray, handlers, GPU drawing | various | Yes | No | |

What we should do differently: keep cut planes and connectors as editable parameters; place connectors inside an inset of the cap polygon with wall-depth checks; give sockets explicit side and end clearance; batch cutters before one boolean per part; run in a worker; verify every result.

## 10. Relationship with snapsplit3d.com

No evidence of any relationship was found.
- Repo: no mention of `snapsplit3d`, `GN3D` or `Van Giang` in the diffs of all 290 commits (`git log --all -i -G`), and no `snapsplit3d` in commit messages, the README or issue #23. [CODE]
- Gumroad, Superhive and Blender Extensions pages: no mention. [DOC]
- snapsplit3d.com's legal page names a different operator: Huynh Van Giang, individual developer, Ho Chi Minh City, "Developed by GN3D". It lists Blender only as a third-party trademark. [DOC]
- The snapsplit3d.com home, legal, about and licences pages mention neither betakontext nor Medicus. The licences page lists no GPL component and calls its geometry engine proprietary. [DOC]
- Not checked: the web app's own code. [UNVERIFIED]

## 11. Issues, releases, limits of this review

- One issue ever (#23, units, closed). No GitHub releases and no tags. 36 stars, 3 forks. [DOC]
- README contradicts itself: the Freehand section says repeated cuts are unsupported, while the 0.2.1 changelog and the code support them. It also lists "decapping tools"; no such operator exists. [CODE][DOC]
- Not verified: behaviour in Blender, print fit, snap strength, run times, the packaged store zips (not downloaded), and whether they match this commit.

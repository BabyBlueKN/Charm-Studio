# How existing products split 3D models for 3D printing

Access date for every URL, commit and issue below: **2026-12-16**.

**Tags**
- VERIFIED: read in source at the pinned commit, in release notes, on a GitHub issue/PR, or on the vendor's own docs page.
- CLAIMED: stated by the vendor or by press; not tested.
- INFERRED: my conclusion from source or docs.
- UNVERIFIED: seen only in a search snippet, or the page refused automated access.

Nothing was installed or run. All slicer behaviour comes from reading source and release notes, not from testing the programs.

**Pinned versions**

| Product | Commit read | Latest release |
|---|---|---|
| Bambu Studio | `e80c5de18619d4a242c687fe2684c53fe4501ed9` (master, 2026-12-16) | [v02.09.02.65](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.65) (2026-12-08) |
| OrcaSlicer | `1259c4690f405b83d440db67460a0c58b9098c41` (main, 2026-12-16, 2.6.0-dev) | [v2.5.4](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4) (2026-12-14) |
| PrusaSlicer stable | `9d6d12461f0ac466fa3f923a266a6ba818ef464a` | [version_2.9.8](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_2.9.8) (2026-12-10) |
| PrusaSlicer 3.0 alpha | `a765244dc9b12d8c2c9927596cf2a393bf67ff04` (master, 2026-11-24) | [version_3.0.0-alpha15](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_3.0.0-alpha15) (2026-11-24) |

---

## 0. Findings that matter most for our design

1. **None of the three slicers uses a mesh boolean for the cut.** They clip triangles against a plane, chain the intersection lines into 2D polygons, and triangulate the cap in 2D. Dovetail is a sequence of plane cuts. VERIFIED (1.3, 2.2).
2. **No released version of the three slicers has a bounded or curved cut.** The substitute is "cut everything, then right-click a piece to give it back to the other side". VERIFIED in source. Users ask for a bounded plane repeatedly (5.2).
3. **Bambu's "Added support for localized cuts" release note is misleading.** The PR adds a connector ghost preview and auto-centring, not a bounded plane. VERIFIED (1.2).
4. **Connectors are separate volumes, not baked geometry.** The hole is a negative volume that only takes effect at slicing, so holes vanish on STL export. VERIFIED (1.5, 5.2).
5. **Size tolerance is not comparable between slicers.** The same number gives twice the diametral clearance in Bambu. Defaults: Bambu 0.1, Orca and Prusa 0.0. VERIFIED (1.4).
6. **Paint survival is new.** Bambu since May 2026; Orca as an opt-in since 2.4.0; Prusa only in the 3.0 alpha. Prusa 2.9.8 stable still drops it. VERIFIED.
7. **Connectors cannot be edited after the cut in Bambu.** VERIFIED in source. Orca and Prusa probably behave the same, from the shared design. INFERRED.
8. **The closest prior art for a curved cut is an open Orca PR** ([Orca PR #17056](https://github.com/OrcaSlicer/OrcaSlicer/pull/17056)). It uses a signed field and slab removal, without booleans. VERIFIED; unmerged and still under review.
9. **ModelSplitter is the closest browser competitor in scope:** local, free beta, seven cut tools. CLAIMED by press; not tested.

---

## 1. Bambu Studio

Licence AGPL-3.0. Main files: [GLGizmoAdvancedCut.cpp](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp), [CutUtils.cpp](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/CutUtils.cpp), [TriangleMeshSlicer.cpp](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/TriangleMeshSlicer.cpp), [PaintReproject.cpp](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/PaintReproject.cpp).

### 1.1 Modes and options
- Two modes: Planar and Dovetail. VERIFIED, source.
- "Cut to parts" keeps both halves in one object. It is disabled when connectors exist, when pieces were reassigned, or in dovetail mode. VERIFIED, source.
- Per half: keep orientation, place on cut, or flip. VERIFIED, source.
- Shift+drag draws a line and sets a plane perpendicular to the view. VERIFIED, source.
- A "Pick face" plane setter exists ([Bambu PR #12048](https://github.com/bambulab/BambuStudio/pull/12048), merged 2026-08-29), but its UI entry is compiled out with `#if 0`. VERIFIED, source.
- An "Auto Segment" UI is also dead code: [GLGizmoAdvancedCut.cpp#L3089](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L3089). VERIFIED.

### 1.2 Choosing regions on the cut plane; "localized cuts"
- Right-clicking a piece flips it to the other side. The tool performs the cut, splits each half into connected shells and lets the user reassign them. VERIFIED, source (`PartSelection`, `perform_by_contour`: [CutUtils.cpp#L687](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/CutUtils.cpp#L687)).
- Reassigned pieces are concatenated with `mesh.merge`, with no boolean or weld: [CutUtils.cpp#L588](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/CutUtils.cpp#L588). VERIFIED.
- Coincident internal cap faces therefore probably remain where a cut was "undone". INFERRED.
- Release note 2.5.2 ([v02.05.02.51](https://github.com/bambulab/BambuStudio/releases/tag/v02.05.02.51), 2026-03-27) says localized cuts were added. The PR ([Bambu PR #9959](https://github.com/bambulab/BambuStudio/pull/9959), merged 2026-03-18, merge commit `236bfee2e20c5631bfaddbb685eadb309743e289`) adds a connector ghost preview ([GLGizmoAdvancedCut.cpp#L990](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L990)) and the "Middle of geometry" checkbox ([GLGizmoAdvancedCut.cpp#L3302](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L3302)). It does not bound the plane. VERIFIED.

### 1.3 How the cut and cap are made
- `cut_mesh` clips triangles and caches one cut vertex per edge: [TriangleMeshSlicer.cpp#L3467](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/TriangleMeshSlicer.cpp#L3467). VERIFIED.
- The cap comes from chained lines, then polygons with holes, then the GLU tessellator: [TriangleMeshSlicer.cpp#L3378](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/TriangleMeshSlicer.cpp#L3378). VERIFIED.
- It records which source triangle each new triangle came from; cap triangles are marked -1. That map drives paint transfer. VERIFIED.
- Dovetail is 7 plane cuts, three of them for tolerance: [CutUtils.cpp#L834](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/CutUtils.cpp#L834). VERIFIED.
- The cut runs on a worker thread with progress, cancel and undo rollback: [GLGizmoAdvancedCut.cpp#L1346](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L1346). VERIFIED.
- A separate Mesh Boolean tool uses OpenMeshCraft by default with MCUT as fallback: [MeshBoolean.hpp](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/MeshBoolean.hpp). VERIFIED.

### 1.4 Connectors, defaults, tolerance
- Types: Plug, Dowel, Snap, Thread: [Model.hpp#L250](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/Model.hpp#L250). Styles: prism, frustum. Shapes: triangle, square, hexagon, circle. VERIFIED.
- Thread is present at tag v02.05.02.51 and absent at v02.05.00.65. It arrived with [Bambu PR #9959](https://github.com/bambulab/BambuStudio/pull/9959). I found no mention of it in the release notes. VERIFIED.
- Defaults: depth 3.0 mm, size 2.5 mm, depth tolerance 0.1, size tolerance 0.1: [GLGizmoAdvancedCut.hpp#L190](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.hpp#L190). Snap space 0.3, bulge 0.15. VERIFIED.
- Dovetail defaults: flap angle 60 degrees (UI 30 to 120), groove angle 0 (UI 0 to 15), depth and width tolerance 0.1. Groove size scales with the model. VERIFIED, source.

**Tolerance arithmetic** (VERIFIED in source). All three add `radius_tolerance` to the hole's radius. They differ in what the UI value becomes:

| Slicer | Radius added | Default size tolerance | Hole for a 2.5 mm connector at the default | Hole at a UI value of 0.1 |
|---|---|---|---|---|
| Bambu: [GLGizmoAdvancedCut.cpp#L3298](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L3298) | 1.0 x value | 0.1 | 2.7 mm | 2.7 mm |
| Orca: [GLGizmoCut.cpp#L2533](https://github.com/OrcaSlicer/OrcaSlicer/blob/1259c4690f405b83d440db67460a0c58b9098c41/src/slic3r/GUI/Gizmos/GLGizmoCut.cpp#L2533) | 0.5 x value | 0.0 | 2.5 mm | 2.6 mm |
| Prusa 2.9.8: [GLGizmoCut.cpp#L2343](https://github.com/prusa3d/PrusaSlicer/blob/9d6d12461f0ac466fa3f923a266a6ba818ef464a/src/slic3r/GUI/Gizmos/GLGizmoCut.cpp#L2343) | 0.5 x value | 0.0 | 2.5 mm | 2.6 mm |

- Connectors outside the contour, outside the object or overlapping are flagged and block the cut: [GLGizmoAdvancedCut.cpp#L3349](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L3349). VERIFIED.
- No automatic placement of connectors. "Middle of geometry" only centres a connector on the hovered contour. VERIFIED, source.

### 1.5 What a connector is after the cut
- Plug, snap and thread: a negative volume in the upper half and a solid part in the lower half. Dowel: a separate object, plus a hole volume in both halves. VERIFIED: [CutUtils.cpp#L150](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/CutUtils.cpp#L150).
- Holes are subtracted at slicing, not in the mesh. VERIFIED as structure. The STL-export consequence is reported by Orca users (5.2).
- Cut pieces share a cut ID. Deleting a connector prompts the user to break the correspondence. VERIFIED, source (`GUI_ObjectList.cpp`).
- Editing after the cut is an open request: [Bambu #8110](https://github.com/bambulab/BambuStudio/issues/8110). VERIFIED.

### 1.6 Split to objects / parts
- Both split by connected component. An object with several volumes splits by volume. Paint is carried through the face map. VERIFIED, source: [Model.cpp](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/libslic3r/Model.cpp).
- 2.9.2 added "Split selected parts into new objects" ([v02.09.02.62](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.62), 2026-11-24). VERIFIED.

### 1.7 Paint and colour

| Change | Release |
|---|---|
| Plane cut keeps paint ([Bambu PR #10613](https://github.com/bambulab/BambuStudio/pull/10613), credited to the PrusaSlicer fix) | [v02.07.00.55](https://github.com/bambulab/BambuStudio/releases/tag/v02.07.00.55) (2026-05-14) |
| Dovetail cut keeps paint | [v02.08.02.60](https://github.com/bambulab/BambuStudio/releases/tag/v02.08.02.60) (2026-08-14) |
| Boolean, merge and simplify keep paint ([Bambu PR #11444](https://github.com/bambulab/BambuStudio/pull/11444), closed but landed as commit `d19070a05cb03cd8f1d548c38730cc7ff36d3ccc`) | [v02.09.01.70](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.01.70) (2026-11-03) |

- Covers supports, seam, multi-material colour and fuzzy skin. Cap faces are unpainted. VERIFIED, source.
- The first version copied paint per triangle only: [Bambu #10711](https://github.com/bambulab/BambuStudio/issues/10711). The release notes mention small alignment differences near the cut. VERIFIED.
- The tool still shows a paint warning before cutting: [GLGizmoAdvancedCut.cpp#L1266](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L1266). VERIFIED.

### 1.8 Non-manifold input
- No refusal before the cut. If open edges exist afterwards, it offers a repair, on Windows only: [GLGizmoAdvancedCut.cpp#L1459](https://github.com/bambulab/BambuStudio/blob/e80c5de18619d4a242c687fe2684c53fe4501ed9/src/slic3r/GUI/Gizmos/GLGizmoAdvancedCut.cpp#L1459). VERIFIED.

### 1.9 Official wiki
- `https://wiki.bambulab.com/en/software/bambu-studio/cut-tool` returned HTTP 402 to automated access. Not read. UNVERIFIED.

---

## 2. OrcaSlicer and PrusaSlicer

### 2.1 Differences from Bambu

| | Bambu Studio | OrcaSlicer | PrusaSlicer |
|---|---|---|---|
| Connector types | Plug, Dowel, Snap, Thread | Plug, Dowel, Snap | Plug, Dowel, Snap |
| Dovetail | Single | Several per cut ([Orca PR #12318](https://github.com/OrcaSlicer/OrcaSlicer/pull/12318), in [v2.4.0](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.4.0)) | Single |
| Default size tolerance | 0.1 (doubled on diameter) | 0.0 | 0.0 |
| Paint after cut | Kept | Opt-in, experimental ([Orca PR #13472](https://github.com/OrcaSlicer/OrcaSlicer/pull/13472)) | Dropped in 2.9.8 ([CutUtils.cpp#L336](https://github.com/prusa3d/PrusaSlicer/blob/9d6d12461f0ac466fa3f923a266a6ba818ef464a/src/libslic3r/CutUtils.cpp#L336)); kept in [version_3.0.0-alpha15](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_3.0.0-alpha15) |
| Repair after cut | Windows only | All platforms, CGAL ([Orca PR #16366](https://github.com/OrcaSlicer/OrcaSlicer/pull/16366), in [v2.5.0-alpha](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.0-alpha)) | Windows only (2.9.8) |
| Boolean library (separate tool) | OpenMeshCraft, then MCUT | MCUT, then CGAL | CGAL |

All VERIFIED in source or release notes.

- Orca's paint option is Preferences > Developer > "Keep painted feature after mesh change". VERIFIED.
- Orca sinks the hole 0.05 mm through the cut face so the subtraction is clean: [CutUtils.hpp#L16](https://github.com/OrcaSlicer/OrcaSlicer/blob/1259c4690f405b83d440db67460a0c58b9098c41/src/libslic3r/CutUtils.hpp#L16). VERIFIED.
- Orca merges reassigned pieces by filament and settings: [CutUtils.cpp#L429](https://github.com/OrcaSlicer/OrcaSlicer/blob/1259c4690f405b83d440db67460a0c58b9098c41/src/libslic3r/CutUtils.cpp#L429). VERIFIED.
- Orca 2.5.0 adds an experimental parametric **Design tab** with feature history stored in the 3MF ([v2.5.0](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.0), 2026-11-07). VERIFIED in release notes. It overlaps with a CAD app's territory, so watch it.
- Prusa help documents planar and dovetail, plug/dowel/snap, right-click region choice and the Shift two-point plane. Dovetail is unavailable with cut-into-parts. It gives no tolerance guidance. VERIFIED: https://help.prusa3d.com/article/cut-tool_1779
- Orca's wiki page only states the tool's purpose. VERIFIED: https://www.orcaslicer.com/wiki/print_prepare/prepare_cutting_tool

### 2.2 Cap and boolean
- Same method as Bambu: 2D contours plus GLU tessellation, no boolean. Orca: [TriangleMeshSlicer.cpp#L2369](https://github.com/OrcaSlicer/OrcaSlicer/blob/1259c4690f405b83d440db67460a0c58b9098c41/src/libslic3r/TriangleMeshSlicer.cpp#L2369). Prusa: [TriangleMeshSlicer.cpp#L2379](https://github.com/prusa3d/PrusaSlicer/blob/9d6d12461f0ac466fa3f923a266a6ba818ef464a/src/libslic3r/TriangleMeshSlicer.cpp#L2379). VERIFIED.

### 2.3 Open Orca PRs worth reading
**[Orca PR #17056](https://github.com/OrcaSlicer/OrcaSlicer/pull/17056) "Cut along path"** (open, head `41160728aed89b3af7658656fc9c6a208b8b5b59`, updated 2026-12-15). VERIFIED from the PR, its design doc and source.
- The user draws a path. A wall is swept along it, with start, end and depth limits, so the cut can be bounded.
- A signed field is evaluated across the wall. Material within half a kerf is removed, so the kerf is the assembly clearance.
- Only triangles near the slab are refined and clipped. Edge crossings are computed once and shared.
- Caps are triangulated in a 2D chart with earcut plus Delaunay flips.
- The UI shows where the pieces are still joined.
- Loop cuts and connectors are planned as follow-up work.
- A review on 2026-11-19 found that coarse meshes could silently not be cut and that refinement failed on long thin triangles. Both bugs belong to the loop mode, which the author then removed from this PR. The author says they are fixed, with tests, for a follow-up PR; I did not confirm that.
- Lesson: test the cut footprint where triangles cross the slab, not only at their vertices. INFERRED.
- The author discloses AI assistance. VERIFIED. Treat it as a design reference, not as proven code. INFERRED.

**[Orca PR #18308](https://github.com/OrcaSlicer/OrcaSlicer/pull/18308) concentric (cylinder) cut** (open, head `9e05ce5bd3a40630b01b8e5c0785fd745983fadb`): CGAL booleans, no connectors. VERIFIED.

### 2.4 Licence and reuse
- All three repositories are AGPL-3.0 on GitHub, and the READMEs say version 3. I saw no "or later" wording. VERIFIED.
- An AGPL-3.0 project can port this code if it keeps copyright notices, marks changes and offers source to network users. INFERRED, not legal advice.
- Ported parts stay AGPL-3.0, so they could not be dual-licensed or relicensed later without the original authors. INFERRED.
- I did not check the licences of GLU libtess, MCUT, CGAL or OpenMeshCraft (library comparison is out of scope).

### 2.5 Vendor forks
All are AGPL-3.0 with Planar and Dovetail modes. Connector size defaults are the same as Orca's. VERIFIED in source.

| Fork | Version read | Several dovetails | Paint after cut |
|---|---|---|---|
| Elegoo: https://github.com/elegooofficial/ElegooSlicer | v1.5.3.5, `3f1042e9e44c4ad10a721d7c9432c8fe15205202` | Yes | Restore code present |
| Creality: https://github.com/CrealityOfficial/CrealityPrint | v7.3.3, `9c930d82f7111f060899b8489c330abfec08b5ef` | No | Kept since v7.3.0 |
| Anycubic: https://github.com/ANYCUBIC-3D/AnycubicSlicerNext | main, `6103ed8b511609658d00d0538cc7f0609cdb57da` | No | Dropped |
| Snapmaker: https://github.com/Snapmaker/OrcaSlicer | v2.4.2, `e8f1aa06d6881c87083fcb79c674479dae22b6a7` | Yes | Dropped |

---

## 3. General tools: the relevant ideas only

**Blender** (source at `91e1866cf91a54603a5ae8decce693624606633e`; latest tag v5.3.1)
- Boolean solvers are Float, Exact (default) and Manifold. The source describes Manifold as fastest and limited to manifold meshes. VERIFIED: https://github.com/blender/blender/blob/91e1866cf91a54603a5ae8decce693624606633e/source/blender/makesrna/intern/rna_modifier.cc#L3897
- Bisect is a click-drag plane with fill, clear inner and clear outer. VERIFIED: https://github.com/blender/blender/blob/91e1866cf91a54603a5ae8decce693624606633e/source/blender/editors/mesh/editmesh_bisect.cc#L403
- 3D Print Toolbox checks for non-manifold edges and has a Make Manifold repair. UNVERIFIED (snippets of https://docs.blender.org/manual/en/4.1/addons/mesh/3d_print_toolbox.html; the site refuses automated access).
- Bool Tool is now an extension with limited support. UNVERIFIED (snippet of https://extensions.blender.org/add-ons/bool-tool/).

**Autodesk Fusion**
- Mesh Plane Cut offers Trim, Split Body and Split Faces. Fill is none, uniform or minimal. VERIFIED: https://help.autodesk.com/cloudhelp/ENU/Fusion-Mesh/files/MESH-PLANE-CUT.htm
- Users report that the solid Split Body tool fails on converted meshes. UNVERIFIED (snippet of https://forums.autodesk.com/t5/fusion-design-validate-document/split-body-no-intersection-error/m-p/10848678/highlight/true). I could not confirm any facet limit.

**Netfabb**
- Free cut projects a drawn polygon through the part along the view, with an optional cutting depth. Each polygon edge can become dovetail, jagged or puzzle shaped. Stencils can be saved. VERIFIED: https://help.autodesk.com/cloudhelp/2026/ENU/NETF/files/GUID-6D3B50A7-122C-47A7-8359-D3369F36792B.htm
- The same page points to a plane cut with **limited width**, which is prior art for a bounded plane. VERIFIED that it is mentioned; its details were not read.
- Automatic pin creation and inside/outside tolerance. UNVERIFIED (snippet of https://help.autodesk.com/cloudhelp/2024/ENU/NETF/files/GUID-F9721FAE-8762-46AB-995C-E36AEC165FAF.htm).

**Materialise Magics**
- Polyline Cut runs perpendicular to the view, with teeth on chosen segments, clearance for glue and an optional cutting depth. VERIFIED: https://www.materialise.com/en/academy/industrial/magics/video-tutorials/polyline-cut-function
- Lap joints, connector pins and Section Cut. UNVERIFIED (snippets of https://www.materialise.com/en/academy/industrial/magics/video-tutorials/flexible-lap-joint-cuts and https://www.materialise.com/en/academy/industrial/magics/video-tutorials/section-cut-function).

**Meshmixer**
- No longer developed, per an Autodesk note from September 2021. UNVERIFIED (snippet of https://forums.autodesk.com/t5/meshmixer-forum/meshmixers-future/m-p/10573561; the page returned 403).
- Version 3.5.0 is still listed, with plane cuts and booleans: https://marketplace.autodesk.com/apps/2e40e347-0369-4603-b83f-ecab324aed0f. "Separate Shells" was not confirmed from docs.

**Microsoft 3D Builder**
- Unsupported and removed from the Microsoft Store as of July 2024. VERIFIED (see the "Print 3D app" row): https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features
- I found no documentation of its split tool. UNVERIFIED.

**MeshLab** (GPL-3.0; source at `71e7b0b53cd98f520f84cb17b31bac6f1ef947cc`)
- "Compute Planar Section" can also create a filled section and the two split surfaces. Splitting requires a manifold mesh. VERIFIED: https://github.com/cnr-isti-vclab/meshlab/blob/71e7b0b53cd98f520f84cb17b31bac6f1ef947cc/src/meshlabplugins/filter_meshing/meshfilter.cpp#L749
- The filled section is a separate layer, so the halves are not capped solids. INFERRED from the same source.

---

## 4. Dedicated splitters and AI tools

| Name | Exists? | What it does today | Tag and source |
|---|---|---|---|
| **ModelSplitter** | Yes, free public beta | Browser, STL/3MF, local processing. Seven cut tools including plane, drawn line, elastic surface loop and painted region. Cut face can follow the seam, be flattened or be chamfered. Automatic multi-plane split. Pins, loose tenons, magnet sockets, 0.2 mm default clearance. PDF assembly guide. Paid Pro tier via Kickstarter. | CLAIMED: https://www.voxelmatters.com/modelsplitter-splits-3d-models-into-parts-and-shows-you-how-to-put-them-back-together/ |
| | | Clicking one intersection ring limits the cut to that region. Automatic cuts fit the build volume; they do not look for a good seam. | UNVERIFIED (snippet): https://all3dp.com/1/new-model-splitter-tested-easier-faster-than-your-slicer-plus-its-free/ |
| **Split3MF / Rivlo3D** (seen running later: [20](../20-OTHER-SPLITTERS-AND-IDEAS.md)) | Yes | Splits by painted colour, plane or sketch cut, cap method, connectors, fit-to-printer with numbered joints. STL/3MF/OBJ in, 3MF/STL out. Some tools are Pro only. Local or upload: not stated. | CLAIMED: https://split3mf.com |
| **3D Splitter** | Yes, free beta | Browser, local processing. Several planes, alignment holes, dovetails, printer profiles, jigsaw generator. | CLAIMED: https://www.notebookcheck.net/Free-beginner-friendly-3D-printing-tool-slices-models-to-bits-to-easily-print-big-projects-on-small-printers.1184411.0.html |
| **PartFit 3D** | Yes | Browser splitter with repeated plane cuts, fit status and mesh checks. Connectors not mentioned. | CLAIMED: https://partfit3d.com/ |
| **Split3D Print** (Blender add-on) | Yes | Cut limited to the drawn stroke, freehand, surface loop, edge loop, editable curve. Tapered pegs, magnet pockets, 0.5 mm default clearance. GPL; free limited version, $22 full. | VERIFIED in vendor docs, not tested: https://superhivemarket.com/products/split-3dprint/docs |
| **Meshy Auto Split** | Yes | By parts or by colour, up to 10 parts, optional cube or cylinder connector, 3MF up to 16 colours. 10 credits, paid plan. Docs limit it to Meshy-generated models. | VERIFIED in docs: https://docs.meshy.ai/en/webapp/guides/3d-model/auto-split |
| | | The marketing page says uploads work, which contradicts the docs. | CLAIMED: https://www.meshy.ai/3d-tools/3d-model-splitter |
| **Hi3D Split to Print** | Yes | Automatic split of characters plus automatic connectors. | CLAIMED: https://www.voxelmatters.com/hi3d-expands-its-maker-toolset-with-automated-part-splitting-and-assembly-connectors/ |
| | | Connector lists differ between its own guides (mortise and tenon, rivet, ball joint; or ball joint, pin, dovetail). | UNVERIFIED (snippets; the guide pages returned 404): https://www.hi3d.ai/blog/Hi3D-Split-to-Print-Guide/ |
| **3D AI Studio** | Yes | AI split with ball, dovetail or no joints. 30 credits. Textures not preserved. | CLAIMED: https://www.3daistudio.com/blog/split-3d-model-for-printing-ai |
| **Tripo** | Yes | AI segmentation with part-count presets. No connectors seen. | UNVERIFIED (403): https://www.tripo3d.ai/product-doc/studio/module-post-processing/segmentation |
| **Hunyuan3D-Part** | Yes | Part segmentation and generation models. No print connectors found. | VERIFIED as a model: https://huggingface.co/tencent/Hunyuan3D-Part |
| **LuBan 3D** | Yes | Its site says parts are generated within the machine's dimensions. Numbering and connectors are described only by third parties. | CLAIMED: https://www.luban3d.com |
| **Lychee Slicer** | Yes | Planar cut in paid tiers, and a separate Split tool. No connectors found. | UNVERIFIED (docs timed out): https://docs.mango3d.io/?p=1571 |
| **MakerLab (Bambu)** | No split tool found | Bambu co-authored the SegviGen segmentation paper, reported as a SIGGRAPH 2026 paper. Press says no product integration has been announced. | UNVERIFIED (snippets): https://arxiv.org/html/2603.16869v1 and https://all3dp.com/4/bambu-lab-researchers-are-teaching-ai-to-split-models-into-3d-printable-parts/ |
| **Formware online splitter** | Could not verify | Only an online STL repair tool turned up. | UNVERIFIED (snippet): https://formware.co/OnlineStlRepair |
| **"Split3D", "PrintSplit", "SplitMyModel"** | Could not verify | No product with exactly these names found. Nearest: Split3D Print and Printsplitter, both Blender add-ons. | UNVERIFIED (snippet): https://superhivemarket.com/products/printsplitter |

---

## 5. Cut ideas worth learning from

### 5.1 Interaction patterns
- **Draw a line over the model, get a plane perpendicular to the view.** Bambu and Prusa. Netfabb and Magics do the same with polygons. VERIFIED (sources above).
- **Right-click to reassign a piece.** Powerful but hard to discover: Bambu's maintainers admit it is not very intuitive in [Bambu #9884](https://github.com/bambulab/BambuStudio/issues/9884). VERIFIED.
- **Click one intersection ring to limit the cut** (ModelSplitter, UNVERIFIED) and **plane with limited width** (Netfabb). These are the most direct answers to the bounded-plane complaint. INFERRED.
- **Cutting depth** as a simple way to bound a drawn cut (Netfabb, Magics). VERIFIED.
- **Show where the pieces are still connected** ([Orca PR #17056](https://github.com/OrcaSlicer/OrcaSlicer/pull/17056)). VERIFIED. Useful for any bounded cut, where an incomplete cut is easy to make. INFERRED.
- **Ghost preview and contour centring for connectors** (Bambu). VERIFIED.
- **Block the cut on invalid connectors and say why** (Bambu). VERIFIED.

### 5.2 User complaints

| Theme | Evidence (all VERIFIED on GitHub unless noted) |
|---|---|
| Plane is not limited to one region | [Bambu #13429](https://github.com/bambulab/BambuStudio/issues/13429) (open, figure heads), [Bambu #10804](https://github.com/bambulab/BambuStudio/issues/10804) (open, asks for lasso or custom shape), [Bambu #9884](https://github.com/bambulab/BambuStudio/issues/9884) (closed) |
| Flat cuts only | [Orca #17041](https://github.com/OrcaSlicer/OrcaSlicer/issues/17041) (open), [Bambu #3839](https://github.com/bambulab/BambuStudio/issues/3839) (open, puzzle cut, 8 reactions) |
| Several dovetails | [Orca #6976](https://github.com/OrcaSlicer/OrcaSlicer/issues/6976) (45 reactions, now shipped), [Bambu #13185](https://github.com/bambulab/BambuStudio/issues/13185) |
| Connector fit | [Prusa #9794](https://github.com/prusa3d/PrusaSlicer/issues/9794) (0 tolerance default does not fit on FDM), [Bambu #7324](https://github.com/bambulab/BambuStudio/issues/7324) (the opposite: large gap) |
| More connector types | [Bambu #13003](https://github.com/bambulab/BambuStudio/issues/13003) (lap joint), [Bambu #10803](https://github.com/bambulab/BambuStudio/issues/10803) (magnet and insert cavities) |
| Paint lost | [Prusa #9111](https://github.com/prusa3d/PrusaSlicer/issues/9111) (open since 2022), [Bambu #10711](https://github.com/bambulab/BambuStudio/issues/10711), [Orca #17187](https://github.com/OrcaSlicer/OrcaSlicer/issues/17187) (lost in 2.5.0-rc despite the option; closed) |
| Open edges or crash after cut | [Prusa #12509](https://github.com/prusa3d/PrusaSlicer/issues/12509), [Orca #10285](https://github.com/OrcaSlicer/OrcaSlicer/issues/10285) |
| Connector holes lost | [Orca #13369](https://github.com/OrcaSlicer/OrcaSlicer/issues/13369) and [Bambu #4344](https://github.com/bambulab/BambuStudio/issues/4344) (gone on STL export), [Prusa #11415](https://github.com/prusa3d/PrusaSlicer/issues/11415) (gone after reassigning pieces), [Prusa #15849](https://github.com/prusa3d/PrusaSlicer/issues/15849) (open) |
| No editing after the cut | [Bambu #8110](https://github.com/bambulab/BambuStudio/issues/8110) (open) |
| Split by colour | [Bambu #4435](https://github.com/bambulab/BambuStudio/issues/4435) (open), [Orca #6797](https://github.com/OrcaSlicer/OrcaSlicer/issues/6797) (closed as not planned) |
| Split to bed size automatically | https://forum.bambulab.com/t/cutting-big-models-like-luban3d/250540 |
| Hollow models leave no joining surface | https://forum.bambulab.com/t/cut-function-on-hollow-model/144092 (one thread, 2025-02-08) |
| Slicer cuts seen as primitive or crash-prone | https://forum.bambulab.com/t/evolution-of-the-cutting-tool/230471 (one thread, 2026-02-01) |

Of the issues whose reaction counts I checked, only [Orca #6976](https://github.com/OrcaSlicer/OrcaSlicer/issues/6976) is high. The others show that a need exists, not how common it is.

---

## 6. Feature matrix

**Marks:** D = in docs I read. S = in source. M = claimed by marketing or press only. ? = unknown.
"No S" means I looked in the source and did not find it. `~` means a search snippet only, so treat it as weak.

### 6.1 Slicers

| Feature | Bambu Studio | OrcaSlicer | PrusaSlicer 2.9.8 |
|---|---|---|---|
| Plane cut | Yes S | Yes S | Yes S, D |
| Limited / local cut | No S (reassign pieces) | No S (reassign pieces); open PR | No S (reassign pieces) |
| Curved / freehand cut | No S | No S; open PR | No S |
| Auto seam | No S | No S | No S |
| Semantic / AI | No S | No S | No S |
| Fit-to-printer split | No S | No S | No S |
| Support-aware split | No S | No S | No S |
| Split by colour | No (open request) | No (closed as not planned) | ? |
| Connector types | Plug, dowel, snap, thread, dovetail S | Plug, dowel, snap, dovetail (several) S | Plug, dowel, snap, dovetail S, D |
| Auto connector placement | No S (centring help only) | No S | No S |
| Editable after the cut | No S | ? (no evidence of it) | ? (no evidence of it) |
| Hollow-aware cap | Partly S: cap keeps holes, cavity is not filled | Partly S | Partly S |
| Colour preserved | Yes S | Opt-in S | No S (3.0 alpha: yes) |
| UV preserved | ? | ? | ? |
| Runs locally | Yes S | Yes S | Yes S |
| Price / licence | Free, AGPL-3.0 | Free, AGPL-3.0 | Free, AGPL-3.0 |

The "No S" entries for auto seam, AI, fit-to-printer and support-aware cover the cut tool's code, not every file in each repository.

### 6.2 Dedicated splitters

| Feature | ModelSplitter | Split3MF / Rivlo3D | 3D Splitter | Split3D Print (Blender) |
|---|---|---|---|---|
| Plane cut | M | M | M | D |
| Limited / local cut | M~ | ? | ? | D |
| Curved / freehand cut | M | M (sketch) | ? | D |
| Auto seam | No M~ | ? | ? | ? |
| Semantic / AI | ? | ? | ? | ? |
| Fit-to-printer split | M | M | M (printer profiles) | D (printer presets) |
| Support-aware split | ? | ? | ? | ? |
| Split by colour | ? | M | ? | ? |
| Connector types | Pins, tenons, magnets M | Yes, types not listed M | Holes, dovetail M | Peg, magnet D |
| Auto connector placement | ? (auto-sized M) | M~ | ? | ? |
| Editable after the cut | ? | ? | ? | Curve cut only D |
| Hollow-aware cap | ? | ? (cap method M) | ? | ? |
| Colour / UV preserved | ? | Paint M~ | ? | ? |
| Runs locally | M | ? | M | Yes (add-on) |
| Price / licence | Free beta, Pro planned M | Free and Pro M; price ? | Free M | Free limited / $22, GPL D |

PartFit 3D: plane cut M, fit status M, everything else ?. LuBan 3D: fit-to-printer M, everything else ?.

### 6.3 AI services

| Feature | Meshy | Hi3D | 3D AI Studio | Tripo |
|---|---|---|---|---|
| Semantic / AI split | D | M | M | M~ |
| Split by colour | D | ? | ? | ? |
| Connector types | Cube, cylinder D | Several, lists differ M~ | Ball, dovetail M | ? |
| Auto connector placement | ? | M | ? | ? |
| Fit-to-printer / support-aware | ? | ? | ? | ? |
| Colour / UV preserved | Colours in 3MF D | ? | Textures no M | ? |
| Runs locally | ? (web service) | ? (web service) | ? (web service) | ? (web service) |
| Price | 10 credits, paid plan D | ? | 30 credits M | ? |

### 6.4 General tools

| Feature | Blender | Fusion (mesh) | Netfabb | Magics | MeshLab |
|---|---|---|---|---|---|
| Plane cut | S | D | D | ? | S |
| Limited / local cut | ? | ? | D (limited width, cutting depth) | D (cutting depth) | ? |
| Curved / freehand cut | ? | ? | D (polygon) | D (polygon, circular) | ? |
| Joint types | ? | ? | Dovetail, jagged, puzzle edges D; pins ~ | Teeth D; pins, lap joint ~ | ? |
| Cap options | Fill S | None, uniform, minimal D | ~ | ? | Separate layer S |
| Price / licence | Free, open source | Commercial; price not checked | Commercial; price not checked | Commercial; price not checked | Free, GPL-3.0 |

I found no product that documents **support-aware** splitting or an **automatic seam search**. That is absence of evidence from this search, not proof that none exists.

---

## 7. What could not be verified
- **Refused or failed pages:** Bambu wiki (402); Blender manual, All3DP, Fabbaloo, Tripo docs, the Meshmixer forum thread and MakerWorld posts (403); Hi3D guides (404); Lychee docs (timeout); 3dsplitter.com (title only).
- **ModelSplitter:** I did not find its official site. Everything here is from press.
- **Privacy claims:** "runs locally" for browser tools is the vendor's word. I did not inspect network traffic.
- **Behaviour:** no tool was run, so cut quality, speed and real connector fit are untested.
- **Not found:** Formware online splitter; products named exactly Split3D, PrintSplit or SplitMyModel; a MakerLab split tool.
- **Not checked:** UV handling in the slicers; Orca and Prusa source for post-cut connector editing; prices of the commercial tools.

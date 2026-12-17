# 01. Competitive research

Accessed 2026-12-16. Full evidence with commit links: [notes/competitors.md](notes/competitors.md). Rivlo3D, Multipart3D and newer tools: [20](20-OTHER-SPLITTERS-AND-IDEAS.md). No slicer was run for this comparison; slicer behaviour was read from source.

Tags: **O** observed by us, **S** confirmed in source, **D** documented, **C** vendor or press claim, **I** inferred, **-** not found.

## Comparison

| Capability | SnapSplit3D | SnapSplit add-on | Bambu Studio 2.9.2 | Orca / Prusa | ModelSplitter | Charm proposal |
|---|---|---|---|---|---|---|
| Plane cut | O | S | S | S | C | yes, exact numbers |
| Plane limited to one region | - (it cut a forearm by accident, O) | S (stroke picks sections) | workaround: give pieces back by right-click (S) | same (S) | C | **click the ring to cut** |
| True curved cut | O (Snap Loop), D (freehand, 360 loop) | no, always a plane (S) | no (S) | open Orca PR 17056 | C | yes |
| Edit a seam after cutting | O (nodes, Plane/Curve, Auto-Fix) | no (S) | no (S) | I: no | - | yes, as document data |
| Find a seam automatically | O (on hover, one loop) | no (S) | no (S) | no | C | yes, ranked proposals |
| AI part detection | O (19 parts, no names) | no | dead code (S) | no | - | yes, through MCP, with names |
| Fit to printer | D (grid, Smart Split) | equal slices only (S) | no | no | C | yes, best orientation first |
| Split to save time, supports, purge | - | no | no | no | - | **yes, checked by the slicer** |
| Split by filament colour | - | no | open request | closed as not planned | - (Rivlo3D does it, O) | yes |
| Connectors kept in the exported mesh | D | S | no, holes are lost in STL (S) | no (S) | C | yes |
| Paint or colour kept | no colour import documented | lost by Planar Split (S) | yes since 2.7 (S) | opt-in / lost in 2.9.8 (S) | - | yes |

## What this means

1. **Cutting itself is no longer special.** Several free tools do it. The open ground is choosing a split because it prints better, proving that with a slicer, and keeping it editable. No product we found documents support-aware splitting. This reflects our search, not proof.
2. **Region-limited cuts are the clearest unmet request** (Bambu issues 13429, 10804, 9884).
3. **State clearance precisely.** The same 0.1 means 0.2 mm on the diameter in Bambu and 0.1 mm in Orca and Prusa.
4. **Put sockets in the mesh.** Slicer sockets are negative volumes that disappear on STL export.
5. ModelSplitter is the closest browser competitor. We know it only from press coverage.

## Academic work used

TaskPart (arXiv 2612.11164) reports rules for print splits and 45% less support volume than plane cuts on 20 objects. PartAgent shows that regrouping existing regions gives nearly all the gain and redrawing borders almost none. See [07](07-AI-SEGMENTATION-RESEARCH.md) and [08](08-PRINT-OPTIMIZATION-ALGORITHMS.md).

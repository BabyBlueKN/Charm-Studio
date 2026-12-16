# 02. SnapSplit Blender add-on: source analysis

Source: github.com/betakontext/snapsplit at `d963cf6013edb053677f5581091e1538b31e924d`, version 0.2.1, by Christoph Medicus. Read only; never run in Blender. File and line evidence: [notes/snapsplit-blender.md](notes/snapsplit-blender.md).

## Findings

| Area | Finding | Evidence |
|---|---|---|
| Cuts | Every cut is flat. "Freehand" fits one plane to the stroke; only touched sections separate | `ops_freehand.py:135, 1857` |
| Scaling | Each plane cuts every part and keeps empty halves: 8 parts create 254 objects, 12 create 4,094 (calculated) | `ops_split.py:1149-1188` |
| Connectors | Applied at once as booleans; no parameters kept, so they cannot be edited | `ops_connectors.py` |
| Placement | No test for material, edge distance or wall depth | `ops_connectors.py:594, 774` |
| Clearance | PLA 0.20, PETG 0.30, ABS/ASA 0.25, TPU 0.35, SLA 0.10 mm per side, but dovetails get about 0.73 mm because of a fixed extra | `profiles.py:41`, `ops_connectors.py:1916` |
| Snap types | Spheres on a solid pin, no flexing arm | `ops_connectors.py:1553` |
| Bad meshes | Planar Split does not check; Freehand refuses any non-manifold edge | `ops_freehand.py:1153` |

## Is it related to SnapSplit3D?

**No evidence of a link.** The names are similar; that is all. The add-on comes from one author in Berlin. The web app names Huynh Van Giang (GN3D, Ho Chi Minh City). Neither mentions the other in the 290 commits, shop pages or legal pages we checked. We did not inspect the web app's code, so a private arrangement cannot be excluded.

## What to reuse

**Port no code.** It depends on Blender, and it is GPL-3.0-or-later: combining with our AGPL-3.0-only code is allowed, but a TypeScript port would stay under the author's GPL terms. Write these ideas ourselves:

1. Pick the touched section loops, with their holes, and separate only those.
2. Nest section loops into outer borders and holes; check the cap by area and by edges.
3. Commit all or nothing, with full rollback.
4. Keep paired seam records on both pieces, and add the connector settings they leave out.

Alternatives considered: run Blender as a helper (rejected: large install, no browser use, adds nothing Manifold lacks); port `ops_freehand.py` (rejected: licence burden for textbook algorithms).

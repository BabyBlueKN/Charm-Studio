# 06. Geometry engine architecture

Labels: **measured** (our run, Node, synthetic models), **verified** (source read), **inferred**, **open**.

## Decision

Two kinds of geometry, never mixed silently:

| | Made in Charm | Imported |
|---|---|---|
| Truth | OCCT B-rep | Indexed mesh with UVs, colours and source-triangle ids |
| Cut engine | OCCT `planeCut` (existing design) | **Manifold**, in its own worker |
| Label | Exact | "Imported model" |

A Charm part can be *copied* to a mesh when the user wants an organic cut; the copy is a new imported-type object and the original stays.

```mermaid
flowchart LR
  F[STL 3MF OBJ GLB] --> I[io: read, units] --> C[mesh worker: check, repair plan] --> A[(asset store, by hash)]
  A --> M[mesh worker: Manifold]
  P[SplitPlan in document] --> M
  M --> R[parts + caps + ids] --> V[validate] --> UI[viewport] & X[export]
  A --> Q[analysis worker: regions, seams, orientation] --> S[packages/split: candidates, scores] --> P
  S --> B[local slicer helper, optional]
```

## Why Manifold

| Tris | Import | One plane cut | Volume error (relative) |
|---|---|---|---|
| 99k | 0.12 s | 0.15-0.20 s | 1e-12 |
| 299k | 0.24 s | 0.45-0.50 s | 3e-13 |
| 998k | 0.67 s | 1.8-2.1 s | 4e-13 |
| 2.0M | 1.5-1.8 s | 3.6-4.9 s | 7e-13 |
| 4.0M | 4.8 s | 10.7 s | 3e-13 |

Measured. Up to 2M, vertices away from the cut were bit-identical in output and new ones lay within 0.000002 mm of the plane.

| Operation, ~300k triangles | Measured |
|---|---|
| Hollow shell cut | 0.76 s; cap is a ring (1,150 mm², not the 11,590 mm² disc) |
| Region-limited cut, by pieces | 0.94 s; 2 parts instead of 4 |
| Region-limited cut, bounded blade | 0.32 s; also cuts anything else inside the blade's column |
| Curved cut with closed wavy cutter | 0.40 s; 2 parts, no overlap |
| Peg + socket, 0.20 mm gap | 0.29 s |
| Colour + UV + source ids | Kept for all 144,398 source triangles |

**Six real AI figures, full size (measured, e10):** 526k to 1.1M triangles, each one closed single shell. Import 0.4-1.1 s, plane cut 0.7-1.3 s, volume error under 2e-11. One horizontal plane also clipped specks off other parts on figures 1 and 4, which is why localised cuts matter.

**OCCT on dense meshes: no.** 39,600 triangles took 12.1 s to build and 3.7 s to cut (measured).

Alternatives: three-bvh-csg (output may not be closed), CGAL (no official browser build), MeshLib (licence), OpenVDB (rounds detail, loses colours), writing our own cutter as the slicers do (good fallback for plane cuts, but does not cover curves and joints). Full matrix: [notes/geometry-libs.md](notes/geometry-libs.md).

## Rules the engine must follow

1. **`NoError` is not proof.** Two overlapping shells were accepted with 1.36 times the true volume, and an inside-out mesh with negative volume (measured). Check orientation, shell overlap and self-intersection first; compare volumes after every step.
2. **Free every intermediate.** One long process aborted at 2M triangles after earlier objects were not freed; 4M worked in a fresh process (measured). WASM memory does not shrink, so restart the worker after heavy jobs.
3. `merge()` **returns** the repaired mesh in 4.0; it does not change its input (measured, after we got it wrong once).
4. Set `runOriginalID` from `reserveIDs()` and `faceID = sourceTriangle + 1`. With default ids a cap can look like source triangle 0 (verified in source; explicit ids tested).
5. Pin the version. 4.0.0 is one week old; 3.5.5 is the conservative choice. Run the suite on both in phase 1. Use `Mesh64`.
6. Call Manifold directly, not through replicad's `MeshShape`, which has no plane split and drops ids.

## Repair ladder

| Step | Handles | Consent |
|---|---|---|
| 1. Weld identical points | STL soup (measured: fixed) | none, reported |
| 2. `merge(tol)` | Rounding gaps (0.005 mm noise fixed at 0.02, measured) | shown with size |
| 3. Remove duplicates, orient, fill small holes | Holes, flipped and double faces, which `merge` does not fix (measured) | **ask**, show patches |
| 4. Union overlapping shells | Hair pushed into head: volume correct to 0.1% in 0.18 s (measured) | ask; separate shells may be wanted |
| 5. Exact rebuild | Self-intersections | ask. Prototype manifold-rust against Geogram (**open**) |
| 6. Voxel remesh or wrap | Anything left | ask; new object; show deviation; **fills hollow insides**, loses colours |

## Localised cut

```
loops = section(mesh, plane)               // nested into rings with holes
picked = loops under pointer or chosen
[A, B] = split(mesh, plane)
pieces = decompose(B)                      // and A, when both sides are picked
moved = pieces touching only picked loops
if a piece touches picked and unpicked loops: use bounded blade instead,
   and preview everything the blade crosses
kept = union(A, pieces - moved); verify volume(kept)+volume(moved) == volume(mesh)
```
Gluing back adds a few triangles on the healed plane (576 in the test) but no visible line in shape.

## Curved cut: try in order

1. Plane, if the loop is flat enough.
   For coloured or painted areas use the **nearest-surface cut** below; it replaces step 3 there.
2. Height field over the loop's best plane; only when the loop does not fold over itself. It always pulls apart straight.
3. Curved membrane through the loop, closed into a solid outside the model.
4. Otherwise refuse and mark the place.

Accept only if: one membrane, inside the solid, no self-crossing, exactly the expected parts, volume conserved, can be pulled apart. Published tests on hard loops: simple membranes were valid in only 68 to 76%, DiskScissors in 100% at 2.6 s average, native code. Porting it is a later option (**open**).

**First try on real hair (measured, e8 and e9).** Colour region, smoothed border, every border loop closed with a relaxed membrane:

| | Result on six figures |
|---|---|
| Hair as one closed solid, both parts accepted by Manifold | 6 of 6, **one piece by construction** (see below) |
| Volumes add up | better than 1e-12, also by construction: both parts share the same inner surface |
| **Inner surface free of crossings with the skin** | **0 of 6** (163 to 1,755 membrane triangles cross the body skin) |
| Inner surface that would jam in the best straight pull | 0.8 to 6.9 % of its area; hair tips and outer shape not checked |
| Time, Node, not optimised | 24 to 43 s including checks |

The script keeps only the largest hair area and the largest rest, and gives everything enclosed to its neighbour. So the bow, crown and flowers went with the hair, and loose strands of hair colour may have gone to the body. The hair area was picked by eye.

So the idea works and this membrane does not. Closed status, matching volumes and near-zero overlap **all passed while the surface was wrong**: the crossing test is a required gate. The next section replaces it.

### Nearest-surface cut: removes almost all crossings (measured, e11 to e14, spike S1)

```
phi(p)  = signed distance: + when the nearest skin is hair, - when it is the rest
inside  : keep phi near the skin, relax it to a smooth field deeper in (1 mm grid)
cutter  = closed surface phi > 0 (Manifold levelSet, 0.5 mm grid)
hair    = largest piece of model AND cutter;  body = largest piece of model - hair
crumbs cut off from the body stay with the hair
```

Why it works: for a point inside the solid, the nearest skin is always in direct view, so the border can reach the skin only at the edge of the area. The cut itself is an ordinary boolean.

| Six figures, 526k to 1.1M triangles | Old membrane | Nearest surface |
|---|---|---|
| Crossing inner triangles, all six together | 7,568 | **4** (two on figure 2, two on figure 3) |
| Deepest crossing | 0.39 mm | 0.0014 mm |
| Open or wrongly joined edges | 0 | 0 |
| Volume error; overlap | by construction; about 0 | below 2e-11; 0 |
| Hair in one main piece | 6 of 6 | 6 of 6 |
| Skin that changed side at the edge | 0 | 8 to 35 mm² of about 10,000 to 21,000 mm² hair |
| Time in Node, one run each | 24 to 43 s | 27 to 52 s |

The counts come from a second check that uses no Manifold code. **Its first version was broken:** it compared the wrong triangles, reported 0 everywhere and missed a planted 60 mm spike. After the repair it catches the spike and a flipped triangle, and old and new results were measured again with it. Remaining flaws:

- **Four tiny crossings**, far below what a printer can show, so the strict gate of 0 is **not passed on figures 2 and 3**. Cause not found; rounding to 32-bit numbers is one suspect.
- **Crumbs:** up to 12 extra specks in the hair result, under 0.04 mm³ in total. Remove and report them.
- **Edge:** the border is slightly frayed at grid size. Smooth the border line first.
- **Colour clean-up as before:** bow, crown and flowers stay on the hair.

**Does it come off?** In the best straight direction found, 4 to 59 mm³ still collides (under 0.1 % of the hair). Trimming only those spots from the body costs 7 to 183 mm² of its visible skin, at most 0.6 %, and leaves contact under 0.7 mm³. Trimming the hair costs more on every figure, up to 2.1 %. This was a rigid test on slightly simplified parts, without gap, pegs or printing. Trimming changes the model, so the app must show it and ask.

**Three parts meeting:** cut one at a time, largest first, each later cutter applied to all finished neighbours. Keep one shared border polyline per pair so both sides match.

## Performance rules

Work on a ~30k proxy for analysis, a ~200k preview while dragging, and the full mesh on release. Voxels are used only in repair step 6: a 100 mm cube at 0.1 mm is 10⁹ cells, 4 GB as dense 32-bit floats.

# 08. Choosing a split that prints better

## Evidence (Bambu Studio 02.09.02.65 estimates, 0.4 nozzle, 0.20 Standard, PLA Basic)

| Printer | Case | Total time | Filament | Note |
|---|---|---|---|---|
| A1 | Figure, arms out, whole | 94 min | 33.9 g | 3.5 g is support |
| A1 | Same in 4 parts, one plate | 70 min | 30.7 g | no support; more wall |
| X2D | Whole / 4 parts | 72 / 54 min | 33.9 / 30.6 g | |
| **A1** | **Two colours side by side, one plate** | **618 min** | **170.2 g** | parts themselves use 28 g |
| A1 | Same two parts, two plates | 95 min | 28.1 g | user changes plate once |
| X2D | Two colours, one nozzle each | 173 min | 54.1 g | prime tower, little flush |
| X2D | Two plates | 65 min | 28.0 g | |

Synthetic shapes, no pegs, nothing printed. The colour case is close to the best case: both colours share 60 mm of height.

**Conclusions**
1. **Cost follows layers that contain several colours, not coloured area.** A split only helps if it removes colours from layers.
2. Turning a part, or the filament order, can beat a cut. Always include "do not split" as a candidate.
3. Splitting can cost more: extra walls, joints, plates and glue. Never promise savings.
4. On X2D, put two colours on two nozzles first, then split the third.

## Candidates

```
proxy = simplify(mesh, ~30k)
generators: noSplit, flatFaces, hullPlanes, planes at narrow rings, naturalSeams, regions, colourBorders, grid
beam = [whole]                                   // width 8 to 15
repeat up to maxCuts:
  for plan in beam: for cut in generators(worst part of plan):
     child = apply on proxy; reject if a hard rule fails; score
  beam = best, but keep plans that differ
keep 5 plans no other plan beats everywhere; add noSplit
verify on full mesh → slice top 3 (one job at a time) → re-rank on slicer numbers
```

Published work supports this: widths of 4 to 15 capture most of the gain; genetic search and integer programming were slower. Browser timing is **open**.

**Hard rules:** closed parts; every part with its joints fits the usable area; a joint or glue face exists; can be assembled; no part thinner than the limit; locked regions uncut; user's maximum part count; no scaling.

## Score

Each term is divided by the unsplit model's value, so 1.0 means "as now" and lower is better.

| Term | Fast estimate |
|---|---|
| time | plastic volume / flow + layers x layer time + colour changes x change time + plates |
| filament | walls, infill, support, purge |
| support | overhang depth map per direction |
| purge | Bambu's published flush formula x changes; see notes |
| parts, joints, assembly | counts and steps |
| visible seam | seam length x openness, less when in a crease |
| strength | joint area and angle between layers and load, as a ranking only |

| Goal | time | filament | support | purge | parts | seam | strength |
|---|---|---|---|---|---|---|---|
| Fastest | 6 | 1 | 1 | 1 | 1 | 1 | 1 |
| Least filament | 1 | 6 | 1 | 2 | 1 | 1 | 1 |
| Least support | 1 | 1 | 6 | 0 | 1 | 2 | 1 |
| Least colour waste | 1 | 1 | 0 | 6 | 1 | 1 | 1 |
| Best surface | 0 | 0 | 3 | 0 | 1 | 6 | 1 |
| Fewest parts / easiest to build | 1 | 1 | 1 | 1 | 6 | 1 | 1 |
| Strongest | 0 | 0 | 1 | 0 | 2 | 1 | 6 |
| Balanced | 2 | 1 | 2 | 2 | 2 | 2 | 1 |

Weights are starting guesses, kept in `packages/defaults`, to be tuned on the benchmark.

## Orientation

Candidates: flat faces, hull faces, the new cut faces, main axes. Score support, contact, tipping and height; for strength, layers against load. Extends W-24a. Bambu's own orientation code is AGPL and a legal reference.

## Colour splitting

1. Read vertex colours, textures or 3MF paint; sample at region level, not per pixel. First version measured on six real figures: 5 to 11 regions in 4 to 7 s ([07](07-AI-SEGMENTATION-RESEARCH.md)).
2. Merge to the user's real filaments; remove shading and noise.
3. Drop spots below the smallest printable size; they stay painted or join a neighbour.
4. Estimate purge **before** proposing. If a colour sits in few layers, say "not worth a separate part".
5. Cut along the border if the part can be pulled out; otherwise make a shallow inlay. Eyes are inlays or paint by default.

## Honest numbers

Three labels only: **Estimate** (ours), **Bambu Studio estimate** (sliced, with version and profile), **Printed and measured**. Show a range for ours until calibrated. Slicing runs through a local helper, because a browser page cannot start Bambu Studio; without it the app says so and keeps its own estimate.

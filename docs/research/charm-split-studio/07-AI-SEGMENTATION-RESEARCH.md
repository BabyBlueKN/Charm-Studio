# 07. Finding parts: geometry first, AI second

Details and sources: [notes/ai-segmentation.md](notes/ai-segmentation.md). Published scores are the authors' own.

## Decision

0. **If the file has colours, use them first.** See the measurement below.
1. **Geometry makes numbered regions** by creases, thickness and connected pieces.
2. **The assistant, through MCP, looks at pictures** of those regions, then merges and names them. It answers with region numbers only.
3. **Geometry makes the seam.** The user can correct everything before a cut.

This needs no API key and no model download, and it matches the project's AI rule. Pictures of the model do go to the assistant's provider, so the app asks first.

Why not let AI draw borders: in PartAgent nearly all the gain came from regrouping regions and almost none from redrawing masks. Numbered marks raised one model from 25.7 to 86.4 in a small 2023 test. Vision models are imprecise with coordinates.

## Colour first (measured, e7)

Six textured AI figures from the owner, full size. Texture colour per triangle, nine colour groups, smoothing, small islands merged. No AI.

| Figure | Triangles | Regions | Time | Seen in pictures |
|---|---|---|---|---|
| 1 | 714k | 10 | 6.5 s | Hair, bow, face, apple, sleeves apart |
| 2 | 526k | 5 | 3.9 s | Hair incl. bun one region; gloves joined to sleeves and overskirt |
| 3 | 830k | 10 | 5.9 s | Hair and whole braid one region; flowers apart |
| 4 | 740k | 8 | 5.6 s | Hair one, bun another; skirt trim patchy |
| 5 | 1.11M | 11 | 7.1 s | **Hair striped; crown joined to hair** |
| 6 | 672k | 7 | 4.5 s | Hair, face, dress, flower, shoes apart |

Judged by eye, no ground truth yet. The hair cut in [06](06-GEOMETRY-ENGINE-ARCHITECTURE.md) adds a clean-up that merges enclosed areas, which is why bow and crown stay on the hair there. The same figures in SnapSplit3D at its lowest level gave 8 to 26 regions, from files **without** colour, so the two are not a like-for-like contest. Colour fails where neighbours share a colour (gold crown on gold hair) and on uncoloured STL files. There, shape and the assistant take over.

## Shape only, two clicks (measured)

Two clicks, "this part" and "that part": crease-weighted distance, then a minimum cut in the uncertain band.

| Model | Triangles | Pick | Seam | Time |
|---|---|---|---|---|
| Blend 4 mm | 26k | head / body | z 47.7-48.8; narrowest neck 46.75-48.25 | 0.12 s |
| Blend 4 mm | 68k | head / body | z 46.6-48.0; narrowest 47.0-48.25 | 0.25 s |
| Blend 4 mm | 134k | head / body | z 46.6-47.7; narrowest 47-48 | 1.2 s |
| Blend 4 mm | 134k | arm / body | closed loop at the shoulder | 2.2 s |

Plain JavaScript on a smooth synthetic figure with a clear neck. **Not yet shown:** this two-click method on the real figures. On large meshes run it on a proxy, then refine near the seam.

```
w(edge)   = dist * (1 + k * concavity)          // expensive to cross a crease
dA, dB    = dijkstra(seedA, w), dijkstra(seedB, w)
band      = faces with |dA - dB| / (dA + dB) < 0.45
cap(edge) = length / (1 + concavity terms)      // cheap to cut in a crease
side      = minCut(band, cap); seam = border(side)
confidence= concave share of seam, length against narrowest ring, stability under seed jitter
```

Automatic proposals without clicks: shape-diameter clusters and far-apart points give seed pairs; repeat with jitter, merge equal loops, rank by creases, shortness and votes.

## AI options compared

| Option | Verdict |
|---|---|
| MCP assistant over numbered regions | **First choice** |
| SAM 2.1 tiny, EdgeTAM, SlimSAM in the browser | Optional click helper later; 21-78 MB, Apache-2.0. Browser speed unknown, measure first |
| SAM 3 text prompts | Works in Edge at about 0.8 s per view on a desktop GPU, but 1.7 GB and its own licence |
| GeoSAM2 as a local helper | Best clean licence; lists Linux and CUDA |
| PartField, PartSAM, S2AM3D, P3-SAM | Licences rule them out ([04](04-LICENSING-AND-IP.md)) |
| HoloPart, PartCrafter, BANG | Wrong tool: they create new geometry |

Expect mistakes: on closed single-shell meshes, the best released models reach 53-60 and the best agent 68 on a generous scale. No public test covers chibi figures, so ours must ([14](14-BENCHMARK-AND-VALIDATION-PLAN.md)).

Mechanical parts: skip images. Use flat, cylindrical and conical faces, sharp creases and repeated shapes.

## Fallback order

No assistant → automatic regions with numbers. Regions poor → two clicks. Two clicks poor → brush, or draw a loop. A plane always works.

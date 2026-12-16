# Experiments, 2026-12-16

Real runs. e1 to e6 use synthetic models; e7 to e10 use six AI-made figures supplied by the owner (figures 1 to 6). The figures are private and are not in the repo. Machine: Intel i7-11850H, 15.7 GB RAM, Windows 11, **Node 26.15.0** (not a browser). `manifold-3d` 4.0.0, `replicad-opencascadejs` as pinned by the repo at 4c9e7f8, Bambu Studio 02.09.02.65. One run each unless the result lists several. These are research scripts, not product code.

| Script | Question | Result file |
|---|---|---|
| `e1-plane.mjs` | Plane cut speed and exactness by size | `e1.json` (the 2M and 4M rows end in an engine abort, see e1b) |
| `e1b-limit.mjs` | Same, one fresh process per size | `e1b.jsonl` |
| `e2-ops.mjs` | Hollow, region-limited and curved cuts, peg, colour/UV/source ids | `e2.json` |
| `e3-bad.mjs` | Broken meshes | `e3.json` |
| `e4-occt.mjs` | Dense mesh as OCCT B-rep | `e4.jsonl` |
| `e5-seam.mjs` | Two-click natural seam without AI | `e5.json` |
| `e6-models.mjs`, `e6-slice.ts` | Bambu Studio estimates, whole against split | `e6.json` |
| `e7-colour.mjs` | Parts from texture colour, no AI, six real figures | `e7.json` |
| `e8-hair.mjs` | Hair as one closed solid, six real figures | `e8.json` (its `valid` flag is too weak, see e9) |
| `e9-strict.mjs` | Does the inner cut surface cross the skin or itself? | `e9.json` |
| `e10-plane-real.mjs` | Plane cut on the full-size figures | `e10.json` |
| `e11-nearest.mjs` | **Curved cut by nearest surface**, hair on six figures | `e11.json` |
| `e12-strict.mjs` | Second check without Manifold: edges and crossings | `e12.json`; old method in `e12-old-method.json`; planted faults in `e12-planted.json` |
| `e13-pull.mjs` | Can the hair slide off in one straight move? | `e13.json` |
| `e14-trim.mjs` | Trim only what blocks the move | `e14.jsonl` |
| by hand | The same figures in SnapSplit3D | `ss3d-figures.json` |

To rerun: put the `.mjs` files in an empty folder, `npm i manifold-3d@4.0.0`, make `out/`, run with Node. `e4` and `e6-slice` run inside a repo checkout (`tools/`, `tools/printopt/`) because they use its packages.

Known weak points: e1 to e6 use smooth synthetic shapes; e7 to e10 cover one style (chibi figures in gowns, one generator); the split models in e6 have no pegs; slicer figures are estimates, nothing was printed.

For e7 to e10 set `FIGURES` to a folder of textured GLB files. e7 also needs `out/figN.col`, three bytes of texture colour per triangle, which we sampled in a browser canvas. e9 needs `three` and `three-mesh-bvh`. e11 reads the hair mask that e8 writes to `out/figN.lab`; run it one figure per process, because it does not free memory. The hair region number per figure in e8 was chosen by eye.

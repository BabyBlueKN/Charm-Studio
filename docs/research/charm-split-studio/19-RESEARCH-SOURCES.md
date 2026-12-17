# 19. Sources

Read on 2026-12-16. Links sit next to the claims in the notes; this page lists the versions and the main ones.

**Evidence words:** *measured* = we ran it; *verified* = we read the source or page; *seen* = observed on screen; *inferred* = conclusion; *folklore* = repeated advice without data; *open* = unknown.

## Code read

| Source | Version | Used for |
|---|---|---|
| Charm Studio | `4c9e7f8597684e987d73409f9f14744f43d14871` | Everything about this repo |
| [SnapSplit add-on](https://github.com/betakontext/snapsplit) | `d963cf6013edb053677f5581091e1538b31e924d`, 0.2.1 | [02](02-SNAPSplit-BLENDER-SOURCE-ANALYSIS.md) |
| [Bambu Studio](https://github.com/bambulab/BambuStudio) | `e80c5de18619d4a242c687fe2684c53fe4501ed9`; release 02.09.02.65 | Cut tool, slicing |
| [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) | `1259c4690f405b83d440db67460a0c58b9098c41`; release 2.5.4 | Cut tool, open pull requests |
| [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer) | `9d6d12461f0ac466fa3f923a266a6ba818ef464a` (2.9.8), `a765244dc9b12d8c2c9927596cf2a393bf67ff04` (3.0 alpha) | Cut tool |
| [Manifold](https://github.com/elalish/manifold) | 4.0.0 `2800e3b4`, master `7bcb966b` | Mesh engine |
| [CGAL](https://github.com/CGAL/cgal) | 6.2.1 `28811b67` | Comparison |
| [libigl](https://github.com/libigl/libigl) / [Geogram](https://github.com/BrunoLevy/geogram) / [manifold-rust](https://github.com/larsbrubaker/manifold-rust) | `fef4d6da` / `a768d5a2` / `0ea2b7f5` | Comparison, repair |
| [Blender](https://github.com/blender/blender) | `91e1866cf91a54603a5ae8decce693624606633e` | Cut tools |
| Layerling | `84ab646b` | Reuse already planned in PRINT_READY_PARTS |

## Products seen or read

| Product | How | Page |
|---|---|---|
| SnapSplit3D Pro | Hands-on, owner's account | [studio](https://studio.snapsplit3d.com), [observations](notes/snapsplit3d-pro-observed.md) |
| ModelSplitter | Articles | [VoxelMatters](https://www.voxelmatters.com/modelsplitter-splits-3d-models-into-parts-and-shows-you-how-to-put-them-back-together/) |
| Rivlo3D | Own demo model, terms, prices | [editor](https://rivlo3d.com), [notes](20-OTHER-SPLITTERS-AND-IDEAS.md) |
| Multipart3D | Own demo model | [site](https://multipart3d.com) |
| PrintPal, SupaVoxel, SpliceSTL and others | Public pages, claims only | [20](20-OTHER-SPLITTERS-AND-IDEAS.md) |
| Meshy Auto Split | Guide | [guide](https://docs.meshy.ai/en/webapp/guides/3d-model/auto-split) |
| Hi3D, 3D AI Studio, Tripo, Luban and others | Pages and articles | [notes/competitors.md](notes/competitors.md) |

## Main papers

| Topic | Paper |
|---|---|
| Splitting to fit a printer | [Chopper, 2012](https://gfx.cs.princeton.edu/pubs/Luo_2012_CPM/chopper.pdf) |
| Splitting for less support | [Pyramidal parts, 2014](https://www2.cs.sfu.ca/~haoz/pubs/hu_siga14_pym.pdf), [Dapper, 2015](https://www.cs.utexas.edu/~huangqx/Chen15SiggA.pdf) |
| Curved cut surfaces | [DiskScissors, 2026](https://graphics.cs.uni-paderborn.de/papers/DiskScissors_Hinderink_EG2026.pdf) |
| Height-field parts | [Filoscia et al., 2020](https://iris.cnr.it/retrieve/f63120e6-91cc-45f3-9d8a-0165b446ccbe/prod_431579-doc_154329.pdf) |
| Inside-outside test | [Fast winding numbers](https://dgp.toronto.edu/projects/fast-winding-numbers) |
| AI part models and their licences | [notes/ai-segmentation.md](notes/ai-segmentation.md) |
| Joints, strength, flush volume | [notes/fabrication-algorithms.md](notes/fabrication-algorithms.md) |

## Standards and platform

[MCP tools](https://modelcontextprotocol.io/specification/latest/server/tools), [WebGPU](https://www.w3.org/TR/webgpu/), [local network access in Chrome](https://developer.chrome.com/blog/local-network-access), [GPL questions](https://www.gnu.org/licenses/gpl-faq.html).

## Our own experiments

[experiments/README.md](experiments/README.md), with scripts and raw results.

## Not checked

Patents; SnapSplit3D's code, network traffic and server; any printed part; any browser timing; every paid competitor except SnapSplit3D.

# 04. Licensing and IP

Engineering reading, not legal advice. Charm Studio is AGPL-3.0-only, personal use, no commercial plans (DECISIONS). Sources: [notes/geometry-libs.md](notes/geometry-libs.md), [notes/ai-segmentation.md](notes/ai-segmentation.md).

| Item | Licence | Use |
|---|---|---|
| manifold-3d | Apache-2.0 | **Yes**, main mesh engine |
| three-mesh-bvh, meshoptimizer, PMP, geometry-central, CoACD | MIT | Yes |
| libigl core | MPL-2.0 | Yes; not its `copyleft/` folder without treating it as GPL |
| manifold-rust | Apache-2.0 | Yes, prototype for repair |
| Geogram | BSD-3 core | Yes, only with Triangle, HLBFGS and TetGen switched off |
| CGAL mesh packages | GPL-3.0-or-later | Allowed; avoid, no official browser build |
| OCCT / replicad | LGPL-2.1 + exception / MIT | Already used |
| Bambu, Orca, PrusaSlicer source | AGPL-3.0 | Allowed with notices; prefer own code |
| Layerling | AGPL-3.0-only | Yes, with credit, as the owner prefers |
| SnapSplit add-on | GPL-3.0-or-later | Ideas only |
| SnapSplit3D | Proprietary | Reference for behaviour only |
| **MeshLib, ManifoldPlus** | Non-commercial | **No** |
| SAM 2.1, EdgeTAM, SlimSAM, GeoSAM2 | Apache-2.0 | Optional later |
| **PartField, PartSAM, S2AM3D** | Non-commercial NVIDIA terms, directly or through parent weights; some copies are labelled MIT | **Do not ship** |
| **P3-SAM, X-Part** | Not licensed in the EU, UK or South Korea | **Do not ship** |
| PartLLM | Label and parent weights disagree | Do not ship |
| SAM 3 | Meta's own licence | Not in the repo |

## Rules for implementers

1. Every new dependency: exact version, `THIRD_PARTY_LICENSES` entry, and for WASM the source revision and build flags.
2. A model's licence includes its **parent weights**. A model card label alone is not enough.
3. Whoever studied SnapSplit3D's interface writes requirements, not screens. Screens come from our [10](10-UX-UI-SPECIFICATION.md) and `VISUAL_SYSTEM.md`.
4. Do not use the names SnapSplit, Snap Loop, Wave Lock or SS3D in the product.
5. "Charm Split Studio" is a working title; no trademark search was done.

6. The owner asked for everything SnapSplit3D does. We match **capabilities** with our own code, names and screens, not their code, look, texts or demo models.
7. The owner's test figures stay out of the repo. They look like well-known film characters, so selling prints or files of them would need a separate rights check.

Unresolved: no patent search was done. US10248740, US11203157 and US9704262B2 turned up in web searches and were not analysed. This matters if the project ever becomes commercial.

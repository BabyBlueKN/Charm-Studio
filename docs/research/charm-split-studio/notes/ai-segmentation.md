# AI part identification on arbitrary meshes, for proposing print splits

Research notes for Charm Studio. All sources accessed 2026-12-16 unless stated.
Nothing was downloaded as weights and no model was run. Every accuracy or speed figure is somebody else's measurement.

**Tags**
- VERIFIED: I read it in the primary source (licence file, repository, spec, API metadata, config file).
- CLAIMED-BY-AUTHORS: a measurement or claim made by the people who built the thing, read in their paper or card.
- INFERRED: my reasoning from verified facts. Treat as opinion.
- UNVERIFIED: seen only in a search snippet, or could not be checked.

Licence remarks are a reading of the texts, not legal advice.

---

## 1. Bottom line

1. **Deterministic over-segmentation first, assistant second.** Geometry code produces numbered regions. The assistant connected over MCP looks at rendered views and merges, names and selects those regions. Geometry makes the cuts. This needs no API key, no model download and no new licence. (INFERRED, evidence in section 5)
2. **No 3D-native part model is both good and cleanly licensed, and none runs in a browser today.** PartField, PartSAM, S2AM3D, P3-SAM and PartLLM each carry a restriction on code, weights or parent weights. Two of them (S2AM3D, PartLLM) currently show a more permissive label than their parent weights allow; PartSAM did until August 2026. (VERIFIED facts, section 3)
3. **Cleanest local-GPU candidate: GeoSAM2** (Apache-2.0 code and weights, built on Apache-2.0 SAM 2.1). Also the most plausible to port to the browser later, but nobody has published a port. (licence VERIFIED, port INFERRED)
4. **The only AI that is practical in the browser now is 2D:** SAM 2.1 tiny or SlimSAM as an optional click-to-select helper, projected to faces through an id buffer. Untuned SAM 2 on normal renders is clearly weaker than tuned models. (sections 4 and 6)
5. **Expect proposals that need correction.** On watertight meshes, the closest public stand-in for AI-generated single shells, the released class-agnostic models reach about 53-60 mIoU and the best agentic one 68, under a metric that flatters all of them. Nothing published measures chibi figurines. (section 2)

---

## 2. How to read the accuracy numbers

### 2.1 The metric is generous
- For each ground-truth part, the score is the best IoU among all predicted parts, then averaged. Extra or wrong parts cost nothing. VERIFIED: GeoSAM2 s6.2 https://arxiv.org/html/2508.14036 ; PartAgent s4.1 https://arxiv.org/html/2611.32554
- Multi-scale methods (PartField, SAMPart3D) generate 20 segmentations per object and keep the best against ground truth. A user has no ground truth to choose with. VERIFIED: PartField s4 https://arxiv.org/html/2504.11451
- So real unattended quality is lower than every figure below. INFERRED

### 2.2 Mesh connectivity leaks the answer on artist meshes
- PartSAM ran PartField with a **randomly initialised, untrained** network. With mesh connectivity it still scored **65.6** on PartObjaverse-Tiny. The trained one scored 79.2 with connectivity and 51.5 without. CLAIMED-BY-AUTHORS: PartSAM Table 4 and A.2.5 https://arxiv.org/html/2509.21965
- AI-generated single shells have no such connectivity, so the 79-84 headline figures do not apply to them. PartSAM states that PartField's performance drops significantly on generated meshes. CLAIMED-BY-AUTHORS (same source)
- **Numbers to plan with: "without connectivity" or "WT" (watertight).**

### 2.3 Same benchmark, different papers, different scores
PartObjaverse-Tiny, class-agnostic mIoU, for the same released models:

| Model | Own paper | PartLLM paper | PartAgent paper | Point2Part paper |
|---|---|---|---|---|
| PartField | 79.18 with connectivity | 51.5 | 58.27 | 69.10 |
| PartSAM | 69.5 without / 81.3 with | 69.5 | 65.58 | 50.31 |
| P3-SAM | 59.88 without / 81.14 with | 59.9 | 55.22 | 54.66 |

Sources: each paper's tables (2504.11451, 2509.21965, 2509.06784, 2609.25832, 2611.32554, 2609.38180). CLAIMED-BY-AUTHORS. Differences under about 5 points between papers mean nothing. INFERRED

### 2.4 Best available proxy for our models: PartObjaverse-Tiny-WT (watertight)
All six re-run by the PartAgent authors on the same watertight meshes. CLAIMED-BY-AUTHORS: Table 1, https://arxiv.org/html/2611.32554

| Method | Human shapes | Overall |
|---|---|---|
| Find3D | 24.58 | 19.90 |
| PartSAM | 54.93 | 53.12 |
| P3-SAM | 59.65 | 54.85 |
| SAMPart3D | 60.39 | 59.53 |
| PartField | 61.54 | 59.88 |
| PartAgent (P3-SAM + image model + VLM) | 70.97 | 68.41 |

PartObjaverse-Tiny has 200 objects, 29 of them human-shaped. VERIFIED: https://github.com/Pointcept/SAMPart3D/blob/main/PartObjaverse-Tiny/PartObjaverse-Tiny.md

---

## 3. 3D part segmentation models

### 3.1 Methods that label an existing mesh

mIoU = PartObjaverse-Tiny / PartNetE, class-agnostic, from the method's own paper unless noted. All figures CLAIMED-BY-AUTHORS. Licence columns VERIFIED from licence files or cards unless noted.

| Method | Output and prompts | mIoU | Time, hardware | Weights size | Code licence | Weights licence and catch |
|---|---|---|---|---|---|---|
| **GeoSAM2** (CVPR 2026) | Per-face labels from a click or 2D mask on one view; 12 views | 84.1 / 74.4 | ~30 s | 616 MB, 308 MB bf16 | Apache-2.0 | **Apache-2.0**, base SAM 2.1 B+. Needs Linux, CUDA GPU, Blender. Best of 4 input views kept in evaluation |
| **PartField** (ICCV 2025) | Feature field, then clustering into a hierarchy; no text | 79.2 with conn., 51.5-54 without / 59.1 | ~10 s | 1244 MB | NVIDIA, non-commercial | **NVIDIA, non-commercial "research and educational purposes only"** |
| **PartSAM** (ICLR 2026) | Click prompts + automatic | 69.5 without conn. / 72.4 | 4-12 s, H20 | 900 MB | MIT + NVIDIA parts | Pipeline falls under NVIDIA terms, README says so |
| **S2AM3D** (CVPR 2026 oral; V2 2026-11-13) | One click + scale slider; V2 whole-shape at 3 granularities | 63.3 / 78.0 (V1) | ~3 ms per prompt after encoding | V1 1243 + 165 MB, V2 487 MB | "MIT" | "MIT", **but encoder initialised from PartField weights and NVIDIA-proprietary headers in repo** |
| **P3-SAM** (ECCV 2026) | Click + automatic, multi-scale masks | 59.9 without conn., 81.1 with, 58.1 WT / 65.4 | ~8 s; 19.1 s on A100 per Point2Part | 451 MB | Tencent community | **Excludes EU, UK, South Korea, output included.** Built on Sonata weights (CC-BY-NC 4.0) |
| **PartLLM** (2026-09) | Named parts, text prompts, clicks, granularity | 78.8 / 50.1 (text-guided) | 4.8-16.3 s for 5-30 parts, H20 | 9.8 GB | Apache-2.0 | Card has no licence; **encoder initialised from Utonia weights (CC-BY-NC 4.0)**, trained partly on Tencent HY3D-Bench |
| **SegviGen** (TOG 2026) | Click, automatic, or guided by a 2D map | 50.6, 63.0 with 2D map / - | 2.6 s at 12 steps | 7.9 GB each | MIT | MIT. Linux, **at least 24 GB GPU** |
| **Point-SAM** (ICLR 2025) | Click prompts on points | IoU@1 24.9-31.5, @10 68-74 | ~5 ms per prompt | 1244 MB | MIT | Apache-2.0 on card. Trained on PartNet, ScanNet and others |
| **SAMPart3D** | Automatic, scale value | 53.5 / 56.2 | ~15 min per shape (optimisation) | 452 MB | MIT | MIT |
| **SAMesh** | Automatic; SAM 2 on normal + SDF renders | 56.9 / 26.7 | ~7 min | SAM 2 | **No licence file** | SAM 2 is Apache-2.0. Use the idea, not the code |
| **Find3D** | Text prompts | 21.3 / 21.7 | 0.9 s, A100 | 185 MB | MIT | MIT. Accuracy too low |
| **MeshFM** (2026-07) | Features to cluster; rotation-robust | 59.8 / 43.0 (instance) | 0.13 s for ~72k faces | 125.5 M params | **No licence file** | Not stated |
| **PartSLIP** / PartSLIP++ | Text prompts, multi-view detector | 31.5 / 34.9 (PartSLIP) | ~4 min / 174 s | - | ++: MIT | Multi-model pipeline |
| **SATR** | Text, multi-view detector | 12.3 semantic (SAMPart3D paper) | - | GLIP | MIT | Superseded |
| **PartDistill**, **3D Highlighter**, **MeshSegmenter** | Text | PartDistill 39.9 PartNetE semantic | Highlighter ~5-10 min per part (SATR paper) | - | No licence found by GitHub | Research only |
| **Point2Part** (2026-09) | One click per part, exclusive partition | 69.8 (one prompt per part) | 0.3 s, A100 | - | No licence, **no code yet** | "Coming soon" on 2026-12-16 |
| **PartAgent** (2026-11) | VLM + image model over P3-SAM | 65.8, 68.4 WT / 71.4 | not reported | - | **No code yet** | Needs paid cloud models |
| **TaskPart** (2026-12-07) | Named parts under task rules, incl. "3D print" | name accuracy .840, per-name mIoU .698 | not reported | - | Page only, no code found | Cloud planner + painter |
| **FlexPart** (2026-10) | Text, 3 granularities | 68.1-69.1 | - | - | Release not confirmed | - |

Source links:
- GeoSAM2: https://github.com/VAST-AI-Research/GeoSAM2 , https://huggingface.co/VAST-AI/GeoSAM2 , https://arxiv.org/abs/2508.14036
- PartField: https://github.com/nv-tlabs/PartField/blob/main/LICENSE , https://huggingface.co/mikaelaangel/partfield-ckpt
- PartSAM: https://github.com/czvvd/PartSAM , https://github.com/czvvd/PartSAM/issues/6 , https://huggingface.co/Czvvd/PartSAM
- S2AM3D: https://github.com/sumuru789/S2AM3D , https://arxiv.org/abs/2512.00995 , https://huggingface.co/HITshan/S2AM3D_Model
- P3-SAM / X-Part: https://github.com/Tencent-Hunyuan/Hunyuan3D-Part , https://huggingface.co/tencent/Hunyuan3D-Part/blob/main/LICENSE.txt , https://arxiv.org/abs/2509.06784
- PartLLM: https://github.com/czvvd/PartLLM , https://huggingface.co/Czvvd/PartLLM , https://arxiv.org/abs/2609.25832
- Sonata / Utonia weights: https://github.com/facebookresearch/sonata , https://github.com/Pointcept/Utonia , https://huggingface.co/Pointcept/Utonia
- SegviGen: https://github.com/Nelipot-Lee/SegviGen , https://arxiv.org/abs/2603.16869
- Point-SAM: https://github.com/zyc00/Point-SAM , https://huggingface.co/yuchen0187/Point-SAM , https://arxiv.org/abs/2406.17741
- SAMPart3D: https://github.com/Pointcept/SAMPart3D , https://arxiv.org/abs/2411.07184
- SAMesh: https://github.com/gtangg12/samesh , https://arxiv.org/abs/2408.13679
- Find3D: https://github.com/ziqi-ma/Find3D , https://arxiv.org/abs/2411.13550
- MeshFM: https://github.com/threedle/MeshFM , https://arxiv.org/abs/2607.27592
- PartSLIP++: https://github.com/zyc00/PartSLIP2 ; SATR: https://github.com/Samir55/SATR , https://arxiv.org/abs/2304.04909
- PartDistill: https://github.com/ardianumam/PartDistill ; 3D Highlighter: https://github.com/threedle/3DHighlighter ; MeshSegmenter: https://github.com/zimingzhong/MeshSegmenter
- Point2Part: https://github.com/henrytsui000/Point2Part , https://arxiv.org/abs/2609.38180
- PartAgent: https://github.com/yangcaoai/PartAgent_Agent_for_3D_Part_Seg , https://arxiv.org/abs/2611.32554
- TaskPart: https://jiahao620.github.io/TaskPart/ , https://arxiv.org/abs/2612.11164
- FlexPart: https://arxiv.org/abs/2610.23659

### 3.2 Methods that generate new part geometry (not labels on your mesh)

These output re-synthesised parts. They do not preserve the input surface exactly, so they do not fit "predictions only propose regions". INFERRED

| Method | Input | Time on A100 (Point2Part Table 1) | GPU memory | Licence |
|---|---|---|---|---|
| HoloPart | mesh + segmentation | 99.1 s | not stated | MIT code and weights |
| X-Part (light release) | mesh + P3-SAM | 147.2 s | user reports over 60 GB at defaults, under 48 GB after tuning | Tencent community, same regional exclusion |
| OmniPart | image | 73.3 s | not stated | MIT |
| PartCrafter | image | 84.8 s | at least 8 GB | MIT |
| PartPacker | image | 26.7 s | ~10 GB | **NVIDIA non-commercial** |
| SAM3D-Part (SIGGRAPH Asia 2026) | mesh + click | stage 1 ~10.5 s, H100 | 21.5 GB peak stage 1; reference machine 80 GB | SAM License weights + Tencent ShapeVAE |
| SAM 3D Objects (Meta) | image + mask | - | at least 32 GB, Linux | SAM License. Reconstructs objects from photos; **does not segment a mesh** |
| AutoPartGen | image or mesh | - | not stated | **FAIR Noncommercial Research License**; a re-implementation |
| BANG | mesh or image | ~45 s per asset | not stated | No public code found |
| CubePart | mesh + part names | 29.1 s | not stated | not checked |

Times, memory: CLAIMED-BY-AUTHORS. X-Part memory is from user reports: https://github.com/Tencent-Hunyuan/Hunyuan3D-Part/issues/9 . Other sources: https://arxiv.org/abs/2609.38180 , https://github.com/wgsxm/PartCrafter , https://github.com/NVlabs/PartPacker , https://github.com/Jiahao620/sam3d-part , https://arxiv.org/abs/2609.15639 , https://github.com/facebookresearch/sam-3d-objects/blob/main/doc/setup.md , https://github.com/facebookresearch/AutoPartGen , https://arxiv.org/abs/2507.21493

### 3.3 Licence traps in detail

1. **NVIDIA licence (PartField, PartPacker).** PartField clause 3.3: non-commercial "means for non-commercial research and educational purposes only". Hobby printing is neither, so even private use is a grey area. VERIFIED text, INFERRED reading. https://github.com/nv-tlabs/PartField/blob/main/LICENSE
2. **False "MIT" copy of PartField.** `cad-weights/PartField` on Hugging Face is tagged MIT, but its checkpoint has the same SHA-256 as NVIDIA's original (463efc8a...). The label grants nothing. VERIFIED (file hashes from both repos' headers). https://huggingface.co/cad-weights/PartField
3. **PartSAM.** Was published as MIT; on 2026-08-06 the author corrected it after issue 6. Complete inference is under NVIDIA terms. VERIFIED
4. **S2AM3D.** Repo and weights say MIT. The paper states the encoder "is initialized with PartField pre-trained parameters", and `encoder/partfield/` files carry NVIDIA proprietary headers. Same problem PartSAM had, not corrected. VERIFIED facts, INFERRED conclusion. Whether V2 was retrained from scratch is UNVERIFIED.
5. **Tencent community licence (P3-SAM, X-Part).** Not granted in the **EU, UK or South Korea**. Clause 5(c) also forbids using the **output** outside the territory. 5(b) forbids using output to improve other AI models. Over 1 million monthly users needs a separate licence. VERIFIED
6. **Sonata and Utonia weights are CC-BY-NC 4.0.** P3-SAM uses Sonata's pretrained weights; PartLLM's encoder is initialised from Utonia. PartLLM's "Apache-2.0" therefore sits on non-commercial parent weights. VERIFIED facts, INFERRED conclusion
7. **SAM License (SAM 3, SAM 3D, SAM3D-Part).** Free to use and redistribute, but the licence must travel with it and it adds use restrictions (military, weapons, sanctions), so it is not an open-source licence. `facebook/sam3` downloads are gated. VERIFIED https://github.com/facebookresearch/sam3/blob/main/LICENSE
8. **SAM 2 / 2.1, EdgeTAM, MobileSAM, SlimSAM, EfficientSAM: Apache-2.0.** SAM 2 and EdgeTAM name the checkpoints explicitly. VERIFIED. MobileSAM, SlimSAM, EfficientSAM: repository licence only.
9. **No licence file = no permission:** SAMesh, MeshFM, Point2Part, PartDistill, 3D Highlighter, MeshSegmenter, CoSMo3D. VERIFIED that GitHub detects none.

**What this means for a public AGPL-3.0-only repo** (INFERRED):
- Do not vendor NVIDIA, Tencent, FAIR or SAM-licensed code or weights. Their added restrictions conflict with AGPL's freedom to use for any purpose.
- A separate helper program that the user installs, exchanging files or HTTP messages, keeps the repo clean. The user then accepts the model's terms personally.
- Apache-2.0 models can be fetched on demand with attribution.

### 3.4 ONNX / WebGPU feasibility of the 3D models

I found **no published ONNX or WebGPU export of any 3D part model.** Two extended searches, plus the issue trackers of six repos. UNVERIFIED as a negative.

| Model | Obstacle (INFERRED from dependencies, which are VERIFIED) | Outlook |
|---|---|---|
| GeoSAM2 | SAM 2.1 B+ already exists as browser ONNX; still to export: position-map encoder, LoRA merge, memory attention over 12 views. Blender renders can be replaced by Three.js normal and depth passes | Feasible, real work |
| Point-SAM | ViT part exports; CUDA grouping ops (torkit3d, sampling, neighbours) must be rewritten in WASM. 311 M parameters | Feasible, but weak single-click quality |
| PartField, S2AM3D, MeshFM | PVCNN voxelisation, torch-scatter, triplane transformer; ~106-126 M parameters | Feasible, **blocked by licence** |
| P3-SAM | Point Transformer V3 (sparse convolution, serialisation), custom CUDA code | Hard, blocked by licence |
| PartLLM | 9.8 GB, Qwen3-VL-4B plus PTv3 | Not realistic |
| SegviGen | 7.9 GB flow model, sparse CUDA ops | Not realistic |

---

## 4. Multi-view route: 2D model, id buffer, vote on faces

### 4.1 Does it work? Yes, with a visible quality ceiling

| Evidence | Result | Source |
|---|---|---|
| Untuned SAM 2 on 12 normal-map views | 62.6 PartObjaverse-Tiny, 66.6 PartNetE | GeoSAM2 Table 3 |
| Same pipeline, tuned (GeoSAM2) | 84.1 / 74.4 | same |
| SAMesh: SAM 2 on normals + SDF renders, untextured | 56.9 / 26.7, ~7 min | PartField Tables 1-2 |
| People ranking SAMesh against plain SDF | mean rank 1.18 against 1.82 (lower is better) | SAMesh Table 1 |
| Princeton benchmark, Rand Index error (lower is better) | SAMesh 0.21, SDF 0.22 automatic; **0.18 against 0.17 with known part count** | SAMesh Tables 4-5 |

All CLAIMED-BY-AUTHORS. On classic shapes, multi-view SAM was no better than 2008-era geometry. People preferred it on varied generated meshes.

Which render style matters: normals combined with shape-diameter shading ranked best (2.33), against 2.52-2.59 for normals, SDF or plain shading alone. The gap is small compared with the spread (0.58-0.75). CLAIMED-BY-AUTHORS: SAMesh Table 2

### 4.2 Failure modes, measured
From TaskPart, six fixed views, 3,000 assets. CLAIMED-BY-AUTHORS: s3.2, https://arxiv.org/html/2612.11164
- **22% of the surface is seen in no view, 23% in exactly one.**
- Views disagree on 11% of the surface that more than one view sees.
- Majority voting copies a single view's error to the surface. Smoothing then erases thin parts such as belts and straps.
- Better lifting than voting raised F@5% from .794 to .835.

Others:
- GeoSAM2 still struggles with heavily occluded objects. CLAIMED-BY-AUTHORS (s7.1)
- SAM 2 relies on colour cues that normal maps lack. CLAIMED-BY-AUTHORS (s5)
- SAMesh tends to over-segment. CLAIMED-BY-AUTHORS (GeoSAM2 s6.2)
- On smooth blends, such as hair into head on a single shell, there is no crease for the mask to lock on to, so the boundary is arbitrary. INFERRED. Snap every AI boundary to a deterministic concavity or geodesic cut.

### 4.3 Browser models: sizes, licences

Sizes from the Hugging Face API. VERIFIED. Encoder + decoder unless noted.

| Model | Download | Licence | transformers.js 4.3.2 |
|---|---|---|---|
| SlimSAM-77 | 40 MB fp32, **21 MB fp16**, 14 MB int8 | Apache-2.0 | yes (SAM) |
| MobileSAM (community export) | 45 MB fp32 | Apache-2.0 upstream | use ONNX Runtime directly |
| EdgeTAM | 41 MB fp32, **21 MB fp16** | Apache-2.0 | yes |
| SAM 2.1 tiny | 156 MB fp32, **78 MB fp16**, 34 MB q4f16 | Apache-2.0 | yes |
| SAM 2.1 small | 184 MB fp32, 92 MB fp16, 38 MB q4f16 | Apache-2.0 | yes |
| SAM 3 tracker (clicks, boxes) | 302 MB q4f16, 947 MB fp16 | SAM License | yes |
| SAM 3 text prompts (community export) | 773 MB q4, 0.94 GB, or 1.68 GB | SAM License | **not released**, PR 1977 open |
| CLIP B/16 | 152 MB int8 | check upstream | yes |
| SigLIP B/16 | 153 MB q4f16 | check upstream | yes |
| SigLIP 2 B/16 | 378 MB int8 | Apache-2.0 | yes |
| Grounding DINO tiny | 151 MB q4f16, 204 MB int8 | Apache-2.0 | yes |
| OWLv2 B/16 | 128 MB q4f16, 163 MB int8 | Apache-2.0 | yes |
| Florence-2 base-ft | ~224 MB q4f16 (4 files) | MIT | yes |

Sources: https://huggingface.co/Xenova/slimsam-77-uniform , https://huggingface.co/onnx-community (model names as listed), https://huggingface.co/PulpCut/mobilesam-onnx , https://huggingface.co/CardAnvilModels/sam3-ONNX , https://huggingface.co/ai-babai/sam3-text-onnx , https://github.com/huggingface/transformers.js/pull/1977

### 4.4 Published speeds

| What | Figure | Where measured | Source |
|---|---|---|---|
| SAM 3 text, fp16 | ~0.8 s per image, then ~20 ms + 0.25-0.33 s per phrase | **Edge, WebGPU, RTX 4070 Ti SUPER** | CardAnvil card |
| SAM 3 text, compact | ~2.2 s per image, 0.23-0.33 s per phrase | same | same |
| SAM 2 B+ encoder / click | 179 ms / 69 ms | RTX 3080 Ti, **native** WebGPU (Vulkan), not a browser | https://github.com/wkentaro/osam/pull/121 |
| SAM 1 encoder | WebGPU 19x faster than WASM | laptop RTX 3060; no absolute time given | https://cloudblogs.microsoft.com/opensource/2024/02/29/onnx-runtime-web-unleashes-generative-ai-in-the-browser-using-webgpu/ |
| SAM 3 tracker on CPU/WASM | ~7 min incl. start-up and two predictions | Chromium, no GPU | https://github.com/Kitware/dive/pull/1672 |

CLAIMED-BY-AUTHORS. **I found no trustworthy published browser time for SAM 2.1 tiny, SlimSAM, MobileSAM or EdgeTAM.** That has to be measured on the target machine.

Arithmetic for SAM 3 text on that GPU (INFERRED): 12 views and 8 part names = 12 x 0.8 + 96 x 0.3 = about 38 s. 6 views and 6 names = about 16 s.

### 4.5 Open-vocabulary labelling in the browser
- Text-first 3D results are weak: SATR 12.3 and PartSLIP 24.3 semantic mIoU on PartObjaverse-Tiny, against 34.7 for SAMPart3D. CLAIMED-BY-AUTHORS: SAMPart3D Table 1
- Adding SAM 3 text on top of geometric parts has been built (P3-SAM + SAM 3, names visible areas, geometry fills hidden ones), with pictures but no scores. https://github.com/GzaIcebreak/p3-sam3 VERIFIED that it exists.
- These detectors are trained on photos. Grey, untextured chibi renders are out of domain. INFERRED
- The MCP assistant already does naming better and without a download, so browser labelers are low priority. INFERRED

---

## 5. Assistant over MCP, with numbered regions

### 5.1 Evidence that marks help
- Set-of-Mark, GPT-4V on RefCOCOg referring comprehension: **25.7 without marks, 86.4 with marks.** Only 100 images and 177 instances, 2023 model. CLAIMED-BY-AUTHORS https://arxiv.org/abs/2310.11441
- The same paper says LLaVA-1.5 and MiniGPT-v2 "can hardly interpret the marks". A later study found the method does not transfer well to open models. CLAIMED-BY-AUTHORS https://arxiv.org/abs/2403.02325
- In a grid-puzzle benchmark, drawing helper structure on the image lifted one VLM from 14.4% to 47.8%. Supports "make structure visible". CLAIMED-BY-AUTHORS https://arxiv.org/abs/2608.21170

### 5.2 Evidence on 3D parts
- **PartAgent.** VLM refinement loop started directly from P3-SAM regions: 58.51 to 62.72 (whole partition) and 64.37 (best mask). The loop may also call an image model to repair masks. Full system: 65.98 / 68.94. CLAIMED-BY-AUTHORS s4.3
- **The gain comes from regrouping, not drawing.** Starting from the stronger initial state at 65.11 / 67.60, the full loop reaches 65.98 / 68.94. Without "Compose" (regroup existing regions) it is 65.12 / 67.78, so nearly all the gain disappears. Without "Repair 2D" (redraw masks) it is 65.96 / 68.85, so almost nothing is lost. CLAIMED-BY-AUTHORS Table S2; the reading is INFERRED
- The choice of VLM barely mattered: GPT-6.1-sol 68.94, GPT-6 68.79, GPT-5.6 68.48, Qwen3.5-9B 67.84. CLAIMED-BY-AUTHORS Table 6
- **CubePart** labelled 462K assets with a set-of-mark adaptation: 14 views, each as a pair (shaded with contours and numbers, plus flat colours), GPT-5 returns clusters and names as JSON. I found no measured label accuracy. CLAIMED-BY-AUTHORS https://arxiv.org/abs/2605.28763
- **TaskPart** has a ready-made "3D print" rule set: cut only where printing needs it, a thin protrusion at its root, the base, separately built components; a colour change is not a boundary. On 20 objects, 68% of its cut line lay in concave creases against 14% for plane cuts, with 45% less support volume. Name accuracy .840, so about one name in six is wrong even there. CLAIMED-BY-AUTHORS https://arxiv.org/abs/2612.11164
- **semantic-parts** (small MIT project, pilot scale) uses the same split of work: geometry for what a VLM cannot see, the VLM for what geometry cannot know. Practical lessons: group and name in one call; include a real render beside the painted view; have the model answer with visible labels; close left/right symmetry in code ("wings" came back as 1 of 4). CLAIMED-BY-AUTHORS https://github.com/weikaih04/semantic-parts

### 5.3 Why it should choose regions and not draw boundaries
- Anthropic's own documentation says coordinate and localisation outputs are approximate, and small elements lose precision when an image is downscaled. VERIFIED https://platform.claude.com/docs/en/build-with-claude/vision , https://platform.claude.com/docs/en/build-with-claude/vision-coordinates
- A region id is discrete and checkable. A wrong choice is visible and undoable; a wrong coordinate becomes a bad cut. INFERRED
- The weakness is fixed leaves: if no region border runs along the neck, the assistant cannot create one. So over-segment first, and offer a "split this region further" tool that geometry executes. INFERRED

### 5.4 MCP mechanics
- MCP tool results can carry PNG images and structured JSON. VERIFIED https://modelcontextprotocol.io/specification/latest/server/tools
- Claude Code shows images returned by MCP tools to the model, possibly downscaled. Default output limit 25,000 tokens, also applied to image results. VERIFIED https://code.claude.com/docs/en/mcp
- Image cost is one token per 28x28 patch: a 1000x1000 view is 1,296 tokens, so 8 views are about 10,400. VERIFIED rule, INFERRED sum
- Codex: its source handles MCP image results (merged PRs 17714 and 34206). VERIFIED that the code exists; behaviour not tested. https://github.com/openai/codex/pull/17714
- **Privacy:** rendered views leave the machine for the assistant's provider. This is not a mesh upload, but it needs a visible consent step under the "no silent upload" rule. INFERRED

Suggested tools (INFERRED): `get_regions` (ids, area, neighbours, crease strength, symmetry twin), `render_regions` (paired shaded and flat-colour views with ids), `merge_regions`, `name_region`, `split_region_further`, `propose_print_split` (ids only). Each produces an undoable proposal; none cuts.

---

## 6. Browser runtime facts, December 2026

| Topic | Status | Tag and source |
|---|---|---|
| WebGPU, Chrome and Edge | On by default since 113 on Windows x64, Mac, ChromeOS. Android 12+ from 121. Linux partial from 144 / 147 | VERIFIED https://github.com/gpuweb/gpuweb/wiki/Implementation-Status (edited 2026-10-02) |
| WebGPU, Safari | On by default in Safari 26 on macOS, iOS, iPadOS, visionOS 26 | VERIFIED, same |
| WebGPU, Firefox | Windows since 141, Mac Apple Silicon since 145 / 147. Not stable on Linux or Android | VERIFIED, same |
| Global reach | 86.7% full + 3.3% partial | VERIFIED caniuse data https://github.com/Fyrd/caniuse |
| ONNX Runtime Web | npm latest 1.31.1; core 1.32.0 released 2026-11-13 | VERIFIED npm, https://github.com/microsoft/onnxruntime/releases |
| transformers.js | 4.3.2 (2026-10-28), Apache-2.0, ships a 1.31 dev build of ONNX Runtime Web | VERIFIED npm, https://github.com/huggingface/transformers.js/releases |
| WASM memory | 4 GB ceiling; ORT Web cannot run models over 4 GB | VERIFIED https://onnxruntime.ai/docs/tutorials/web/large-models.html |
| ONNX file | 2 GB protobuf limit; larger needs external data. Chrome ArrayBuffer ~2 GB | VERIFIED, same |
| GPU buffers | Defaults: 128 MiB storage binding, 256 MiB buffer. Higher limits must be requested; Chrome offers tiers up to ~4 GiB depending on GPU | VERIFIED https://www.w3.org/TR/webgpu/ , Dawn `Limits.cpp` |
| WASM threads | Need cross-origin isolation, else ORT runs single-threaded | VERIFIED https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html |
| WebGPU in a worker | Works by loading ORT inside your own worker; ORT's proxy option does not support WebGPU | VERIFIED, same |
| WebNN | **Still behind a flag.** Chrome's origin trial was disabled on 2026-03-27 over release-blocking issues | VERIFIED that a Microsoft engineer documents this with links https://github.com/webmachinelearning/webnn/issues/964 |
| Offline weights | transformers.js supports local model paths and disabling remote models. Browser storage is "best effort" unless `navigator.storage.persist()` is granted | VERIFIED https://huggingface.co/docs/transformers.js/custom_usage , MDN storage quotas |

Practical ceiling (INFERRED): under ~100 MB is comfortable, 300 MB acceptable as an opt-in, 1-2 GB only for enthusiasts. int8 exports can fall back to CPU on WebGPU because some integer ops are missing (stated on the CardAnvil card), so prefer fp16 or q4f16.

---

## 7. Local helper service (Python + CUDA on localhost)

- **What it opens:** GeoSAM2, SegviGen, SAM 3, and user-installed PartField or P3-SAM. INFERRED
- **Windows is the hard part.** GeoSAM2 and SegviGen list Linux; a third-party PartLLM wrapper marks Windows unsupported. Expect WSL2. VERIFIED requirements, INFERRED WSL2. https://github.com/DrHepa/modly-partllm-extension
- **GPU need:** SegviGen at least 24 GB. GeoSAM2 and P3-SAM do not state a minimum. The owner's GPU is unknown to me.
- **Large meshes:** one project running P3-SAM at scale caps input at ~200k faces, maps labels back to the original, and adds a timeout. CLAIMED-BY-AUTHORS https://github.com/weikaih04/semantic-parts/blob/main/P3SAM_NOTES.md
- **Chrome Local Network Access:** since Chrome 142, a page from a public origin needs a permission prompt to reach localhost. A page itself served from localhost should not count as public. VERIFIED first part, INFERRED second. https://developer.chrome.com/blog/local-network-access
- **Role of MCP:** the assistant's MCP server already runs locally, so it can start the helper, pass a temporary mesh file and return a face-label array. The app treats that array like any other region proposal. No API key, nothing leaves the machine. INFERRED

Suggested contract (INFERRED): input is the mesh plus optional clicks; output is one integer per face, optional names and confidence, model name and licence id. Check the face count and a mesh hash, since label order breaks if the loader reorders faces.

---

## 8. Non-AI baselines, for comparison

### 8.1 Princeton Segmentation Benchmark, Rand Index error (lower is better)

| Method | Chen et al. 2009 | SEG-MAT paper 2020 |
|---|---|---|
| People against each other | 0.103 | - |
| SEG-MAT (medial axis) | - | **0.114**, 4.7 s |
| WCSeg (approximate convexity) | - | 0.123, 127 s |
| Randomized cuts | 0.152, 83.8 s | 0.157, 79 s |
| Normalized cuts | 0.172, 49.4 s | 0.178 |
| Shape diameter (SDF) | 0.175, 8.9 s | 0.176 |
| Core extraction | 0.210, 19.5 s | 0.211 |
| Fitting primitives | 0.210, 4.6 s | 0.216 |
| Random walks | 0.214, 1.4 s | 0.230 |
| K-means | 0.251, 2.5 s | 0.255 |

Sources: https://gfx.cs.princeton.edu/pubs/Chen_2009_ABF/paper.pdf Table 1; https://arxiv.org/pdf/2010.11488 Tables 2-3. VERIFIED by text extraction. The extracted columns were shifted by one row; I realigned them by row count and could not view the page image. Times are from 2 GHz-era or the authors' machines.
Most 2009 methods were given the part count. SDF and core extraction were not.

### 8.2 AI against non-AI on the same data
- Princeton: SAMesh (SAM 2) 0.21 against SDF 0.22 automatic, 0.18 against 0.17 with known count. A tie. CLAIMED-BY-AUTHORS
- PartObjaverse-Tiny: an untrained network plus mesh connectivity scores 65.6, above trained SAMesh (56.9) and SAMPart3D (53.5). On **artist meshes with separate pieces, connectivity is most of the answer**. CLAIMED-BY-AUTHORS (PartSAM Table 4)
- I found no published SDF, random-walk or skeleton score on PartNetE or PartObjaverse-Tiny.

So (INFERRED):
- Multi-piece models: connected components first, free and exact.
- Single-shell figurines: concavity or SDF plus graph cut for limbs, neck and base. It will not find painted or flush details (dress edge, shoes), which is where AI could add value.
- Mechanical parts: primitive fitting and sharp edges beat AI in most cases.

---

## 9. Verdict per approach

| Approach | Maturity | Quality to expect on chibi and single-shell AI meshes (INFERRED) |
|---|---|---|
| Deterministic regions (components, concavity, SDF + graph cut) | **Usable now in the browser** | Good at necks, arms, base. Poor at flush clothing and hair blended into the head |
| MCP assistant merging and naming numbered regions | **Usable now** (needs the user's assistant and consent to send images) | Best value for effort. Good at names and grouping; cannot fix a missing border; some names wrong |
| SAM 2.1 tiny / SlimSAM / EdgeTAM click, id buffer, vote | **Usable now in the browser**, opt-in | Helpful for a clicked accessory. Ragged borders, hidden areas unfilled; snap to geometry |
| SAM 3 text prompts in the browser | Works, heavy (0.8-1.7 GB), SAM License | Plausible for hair, dress, shoes if coloured; untested on grey renders |
| CLIP, SigLIP, Grounding DINO, OWLv2, Florence-2 | Usable in the browser, low value here | Weak on untextured parts |
| GeoSAM2 | **Usable with a local GPU service** | Best clean-licence option, demonstrated on generated models (pictures, no score) |
| SegviGen | Local GPU with 24 GB or more | Mixed scores between papers (20.5 to 63) |
| SAMPart3D | Local GPU, ~15 min per model | Too slow for interactive use |
| Point-SAM | Local GPU; browser port conceivable | Needs many clicks |
| PartField, PartSAM, S2AM3D | **Licence blocks shipping**; user-installed at most | ~53-62 on watertight shapes (S2AM3D not measured there) |
| P3-SAM, X-Part | **Licence blocks shipping**; not licensed at all in EU, UK, South Korea | ~55-60 on watertight shapes |
| PartLLM | Licence unclear, 9.8 GB | Strong own scores, but .511 per-name mIoU when TaskPart tested it |
| PartAgent, TaskPart, Point2Part, FlexPart | **Research only**, no usable release found | Copy the ideas, especially the print rules |
| HoloPart, OmniPart, PartCrafter, PartPacker, BANG, AutoPartGen, SAM3D-Part, SAM 3D | Wrong tool: they regenerate geometry | - |
| WebNN | Not ready | - |

Why chibi is harder than the benchmarks (INFERRED): big heads, short limbs and fused hair weaken the thickness and neck cues that geometry methods use, and soft generated creases weaken the cues SAM uses.

---

## 10. Suggested order of work (INFERRED)

1. Deterministic over-segmentation with stable region ids, plus manual merge, split and paint.
2. MCP tools on those regions, using print rules like TaskPart's.
3. A test set of 10-20 of the owner's own models with hand-made regions. No public benchmark answers the chibi question.
4. Only if step 3 shows gaps: opt-in SAM 2.1 tiny or EdgeTAM click tool. Measure speed on the target machine first.
5. Only if wanted: a separately installed GeoSAM2 helper.

---

## 11. Not verified or not found

- Real quality on chibi figurines: nothing published.
- Browser speed of SAM 2.1 tiny, SlimSAM, MobileSAM, EdgeTAM: no trustworthy figure.
- Minimum GPU memory for GeoSAM2, P3-SAM, PartField, PartSAM, S2AM3D, PartLLM: not stated where I looked.
- GeoSAM2's evaluation prompts: the paper does not clearly say where they come from, so its 84.1 may assume good user prompts.
- Whether S2AM3D V2 still inherits PartField weights.
- Absence of ONNX exports for 3D models: based on searches, not proof.
- Licence terms of training data behind Point-SAM, GeoSAM2 (about 4,700 self-annotated objects) and SegviGen.
- All3DP's hands-on reviews of commercial split tools returned HTTP 403. A search snippet says automatic splitting worked mainly for simple humanoids. UNVERIFIED
- The owner's country (decides the Tencent question) and GPU.
- CubePart licence, Codex image behaviour in practice.

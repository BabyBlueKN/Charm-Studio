# Algorithms and engineering basis for automatic splitting (FDM)

All sources accessed 2026-12-16. Tags: **VERIFIED** (source read, or the relevant part of it) / **ABSTRACT-ONLY** (abstract, record or search snippet) / **INFERRED** (my reasoning) / **FOLKLORE** (vendor/forum advice) / **UNVERIFIED**. Runtimes are the authors' native code on their hardware, never browser measurements. Nothing downloaded was executed.

## 0. Recommended stack per mode (INFERRED from the evidence below)

| Mode | Stack |
|---|---|
| Natural seams, no AI | Decimated proxy -> concavity-weighted dual graph -> SDF clusters + random-walk / seeded min-cut candidate loops -> loop refinement on full mesh (Dijkstra) -> rank by concave length fraction, loop length, visibility, cut area |
| Fit to printer | Hull/OBB test against real printer volume -> beam search b=4-10 over planes with Chopper terms -> optionally replace a plane with a nearby natural loop -> connector feasibility as hard constraint |
| Less support / time | Geometry-derived planes + 600-1000 directions, raster support estimate, beam b=10-15, Pareto filter -> slice only the top 3-5 |
| Colour / material | Flush estimate first -> Surface2Volume-style extractability graph cut on tets/voxels -> fallback fixed-depth inlay |
| Cut surface | Plane -> height field over best-fit plane -> harmonic isosurface -> DiskScissors. Validate each, escalate on failure |
| Connectors | Grid-sample sites, inside-distance test, spread for max convex hull, clearance from a per-profile calibration |

## 1. Decomposition for fabrication

**Chopper** (Luo, Baran, Rusinkiewicz, Matusik, TOG 31(6) 2012, DOI 10.1145/2366145.2366148, [PDF](https://gfx.cs.princeton.edu/pubs/Luo_2012_CPM/chopper.pdf)). Algorithm 1 and pp. 4 and 7 VERIFIED; seam, fragility and symmetry formulas (pp. 5-6) could not be displayed, UNVERIFIED.
- Beam search over BSP trees, default b=4. Each step: take the largest part; try uniform + auxiliary normals x offsets; sum weighted objectives; keep sufficiently different cuts; keep the best b trees.
- Theta(P) = number of print volumes tiling P's approximate min OBB. `f_part = (1/Theta0) * sum Theta(P)`; `f_util = max_P(1 - V_P/(Theta(P)*V))`.
- `f_connector = max(max_G A_G/a_G - T_c, 0)`, T_c=10. A_G = area of a cross-section component; a_G = convex hull of feasible connector sites, offset by connector radius. Infinite if a component has no site. Site fit uses a distance field against a few spheres.
- Weights: part 1, util 0.05, connector 1, fragility 1 (0 or infinite), seam 0.1, symmetry 0.25.
- i7-920, 5.9x speed-up on 8 threads. Runtime about linear in b; objective falls little with b, but the authors call the partitions noticeably better.
- [Supplement](https://gfx.cs.princeton.edu/pubs/Luo_2012_CPM/chopper-supp.pdf) VERIFIED, time/parts: Kitten 207 s/6, Armadillo 139 s/5, Fertility 302 s/6, Ant 352 s/11, Chair 1218 s/12. Never more parts than the human users.
- Limits stated: planar BSP only; users wanted seams following curved features. No official code found.
- [pychop3d](https://github.com/gregstarr/pychop3d) (MIT, Python) VERIFIED source; seam and symmetry not implemented; connectors by simulated annealing.

| Work | Method / cost | Limits, code | Tag |
|---|---|---|---|
| [Dapper](https://www.cs.utexas.edu/~huangqx/Chen15SiggA.pdf) TOG 2015, 10.1145/2816795.2818087 | Pyramidal parts -> voxels -> beam pack/cut -> LP refine. 27-98 s global + ~20-30 s local | Pile packing only; small glue areas; no code found | VERIFIED |
| PackMerger CGF 2014, 10.1111/cgf.12353 | Shell segments merged and packed; time -5 to -30%, support -15 to -65%, ~1 min | Greedy | ABSTRACT-ONLY |
| [Attene, Shapes in a Box](https://ar5iv.labs.arxiv.org/html/2104.05281) CGF 2015, 10.1111/cgf.12608 | Tet dual graph contracted bottom-up by (box volume - part volume), then voxel packing. ~95-354 s, up to 216k tets | Needs closed solid; unintuitive cuts | VERIFIED |
| [Hu et al.](https://www2.cs.sfu.ca/~haoz/pubs/hu_siga14_pym.pdf) TOG 2014, 10.1145/2661229.2661244 | Near-pyramidal cells + exact cover; 8-16 min in Table 1 | No optimality guarantee | VERIFIED |
| [Karasik et al.](https://www.cs.huji.ac.il/~raananf/projects/3dpart/3DPrinting.pdf) CGF 2019, 10.1111/cgf.13639 | Recursive random planar split using geometry-derived planes; 0:12-1:13 min, ~10x faster than Hu, ~15% more parts | Planes derived from geometry beat random ones | VERIFIED |
| Wei et al. TVCG 2018, 10.1109/TVCG.2017.2767047 | Skeleton; fewest support-free parts, then shortest cuts | Shell-oriented | ABSTRACT-ONLY |
| [RoboFDM](https://mewangcl.github.io/pubs/ICRA17RoboFDM.pdf) ICRA 2017, 10.1109/ICRA.2017.7989140 | Skeleton + SDF + graph cut, PCA plane per loop, perturb planes; 156-269 s at 6-17k faces | Fails on high genus | VERIFIED |
| [Wu et al.](https://arxiv.org/abs/2004.03450) 2020 | b=50 ~17% better than b=1 at >36x time; b=10 ~6 min | [pymdp](https://github.com/chenming-wu/pymdp) MIT | VERIFIED |
| [Han et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC12735000/) Micromachines 2025, 10.3390/mi16121316 | 1000 Fibonacci normals, Pareto + beam b=15, <=6 cuts: 3.6-10.3 s at 9-34k faces; overhang area down >95% | Multi-direction printing; no code | VERIFIED (fetch summary) |
| Gao et al., Graph. Models 2019, 104:101034 | Genetic algorithm; Kitten (10k faces) 93 s init + 60-491 s | Slow | VERIFIED in part |
| [Muntoni et al.](https://par.nsf.gov/servlets/purl/10078918) TOG 2018, 10.1145/3204458 | Axis-aligned height-field blocks, set cover; minutes to >1.5 h | [Code](https://github.com/alemuntoni/HeightFieldDecomposition) MPL-2.0, needs CGAL + Gurobi; no assembly guarantee | VERIFIED |
| [Filoscia et al.](https://iris.cnr.it/retrieve/f63120e6-91cc-45f3-9d8a-0165b446ccbe/prod_431579-doc_154329.pdf) CGF 2020, 10.1111/cgf.13941 | Concave-biased over-segmentation, ILP of patch -> print direction (supported area x ambient occlusion + seam length x AO); stages take minutes to >1 h at 67-220k faces | No size or assembly constraint; no code found. Best match for hidden seams | VERIFIED |
| [Surface2Volume](https://arxiv.org/abs/1904.10213) TOG 2019, 10.1145/3306346.3323004 | Colour regions -> tets; extraction directions from 4096 samples; multi-label graph cut + interface optimisation; <=10 min usual, 2 h outliers | No connectors; no code found | VERIFIED |
| Herholz 2015 (10.1111/cgf.12556), Wang 2016 (10.1111/cgf.12811) | Height-field segments with deformation; surface-quality-driven split | - | ABSTRACT-ONLY |
| Song 2012; Song 2015 (CAGD 35-36:137-148); CofiFab 2016 (10.1145/2897824.2925876) | Interlocking puzzles / parts / laser-cut core + printed shell | Blocky joints, strict assembly order | ABSTRACT-ONLY |
| DESIA TOG 2018, 10.1145/3272127.3275034 | Directional blocking graphs test interlocking | [Code](https://github.com/KIKI007/DESIA) MIT | ABSTRACT-ONLY |


**Browser suitability (INFERRED):** plane beam search on a 5-30k face proxy in workers is the realistic interactive option. ILP and tet graph-cut methods are background jobs. Avoid a Gurobi dependency.

## 2. Natural seams without AI

**Benchmark** ([Chen et al. 2009](https://gfx.cs.princeton.edu/pubs/Chen_2009_ABF/paper.pdf), 380 meshes) VERIFIED. Rand dissimilarity, lower is better, and 2009 time: human .103; Randomized Cuts .152 (83.8 s); Normalized Cuts .172 (49.4 s); SDF .175 (8.9 s); Random Walks .214 (1.4 s); K-means .251 (2.5 s). Human boundaries are statistically concave. No method wins everywhere.

**Edge costs** (theta = exterior dihedral, pi when flat, smaller when concave; N = face normals):
- Randomized Cuts ([paper](https://www.cs.princeton.edu/~funk/sigasia08.pdf)) VERIFIED: `w = min((theta/pi)^10, 1)`, `cost = length*w`.
- Random walks ([Lai 2008](https://cg.cs.tsinghua.edu.cn/people/~laiyk/papers/spm08seg.pdf)) VERIFIED: `d1 = eta*(1-N_i.N_k)`, eta=1 concave, 0.2 convex (1 and 1 for engineering models); `d = d1/mean(d1)`; `p = length*exp(-d)`, normalised per face. 10k faces 0.34 s, 40k 1.34 s (2008, 6 seeds).
- Katz & Tal 2003 ([PDF](https://www.ee.technion.ac.il/~ayellet/Ps/0325_ayt.pdf)) VERIFIED: dual distance = `delta*geo/avg(geo) + (1-delta)*ang/avg(ang)`; min-cut capacity `1/(1+ang/avg(ang))`.
- SDF, CGAL after Shapira ([docs](https://doc.cgal.org/latest/Surface_mesh_segmentation/index.html)) VERIFIED: smoothness `-log(w*max(1-|theta|/pi, eps))` with CGAL's own angle convention, w=.08 convex, 1 concave, lambda .26; cone 2pi/3, 25 rays, 5 clusters. SDF 20k faces 6.1 s, graph cut 0.16 s. Wants closed, manifold, non-intersecting input.

Pseudocode (INFERRED combination):
```
proxy = decimate(mesh, ~20k); normals smoothed 2-3 passes, only for costs
for dual edge e: c[e] = len[e] * max(0.01, min((theta/pi)^10, 1))
seeds = SDF cluster centres + geodesic farthest points
repeat N times: pick 2 seeds (reject too close); mincut; hash loop; votes += 1
score = wc*concaveFraction + wv*votes + wh*hiddenness - wl*len/sqrt(area)
snap: Dijkstra loop in a narrow band on the full mesh
```
- Randomized Cuts stays stable under Gaussian vertex noise and decimation for main cuts, unstable on symmetric shapes (VERIFIED). AI meshes have bumpy normals and fused or intersecting shells: repair first, smooth normals for cost only, and measure concavity over a band, not a single edge (INFERRED).
- Concavity-aware fields, Au et al. 2012 (10.1109/TVCG.2011.131): isolines gather at concave seams. ABSTRACT-ONLY; weights not verified.
- Inside test on dirty meshes: fast winding numbers, Barill 2018 (10.1145/3197517.3201337) ABSTRACT-ONLY; [code](https://github.com/sideeffects/WindingNumber) MIT.

## 3. Curved separating surfaces

- **[DiskScissors](https://graphics.cs.uni-paderborn.de/papers/DiskScissors_Hinderink_EG2026.pdf)** (Hinderink & Campen, CGF 45(2) 2026; [code](https://github.com/SteffenHinderink/DiskScissors) MIT, C++) VERIFIED. Tet mesh + loop contractible in the solid -> guaranteed disk. 35,790 tests: 100% success, avg 2.6 s, single thread, rare cases minutes. Baselines: harmonic zero-isosurface valid in **68.0%** (1.1 s), discrete minimal-surface LP **75.8%** (4.1 s). These were hard handle loops; rates on simple limbs may be better (INFERRED).
- Failures: free-floating fill + fairing may leave the solid, cross another wall, or self-intersect. Implicit TPS only approximates the loop. Isosurfaces can have extra components. Tunnel loops admit no disk.
- [CGAL hole filling](https://doc.cgal.org/latest/PMP_Mesh_repair/index.html) VERIFIED: minimises worst dihedral then area; O(n^3), near O(n log n) with Delaunay search; 967 vertices 43 s vs 0.06 s; patches can self-intersect.
- Accept only if (INFERRED): one component, Euler characteristic 1, one boundary equal to the loop; interior strictly inside; no self-intersection; splits solid into exactly two; normals within an open hemisphere of the assembly direction, which Chopper names as the assemblability test for curved cuts (p. 7, VERIFIED).
- Cheap first try: height field h over the PCA plane, Laplace solve with h fixed on the loop. Only valid if the loop projects to a simple polygon; it is then always pull-apart along the plane normal (INFERRED).

## 4. Orientation

- **[Bambu Studio Orient.cpp](https://github.com/bambulab/BambuStudio/blob/master/src/libslic3r/Orient.cpp)** AGPL-3.0, VERIFIED, licence-compatible with Charm Studio. Candidates: current pose, top 10 face-normal groups, top 14 hull groups, principal axes, 18 supplements. Overhang = sum(mean height x area x slope excess); cost balances overhang against bottom area and contour; penalty if bottom < 0.1.
- **Support volume** ([Ezair et al. 2015](https://gershon.cs.technion.ac.il/papers/min_support_3d_print2015.pdf)) VERIFIED: GPU top/bottom depth maps, ~3 ms per orientation at 1024^2 on a GT 630; small error against analytic shapes, not against a slicer.
- Cusp height `h = layer*|cos t|`, t between normal and build axis, 0 when |cos t| = 1; use the area-weighted mean ([Livesu 2017](https://ar5iv.labs.arxiv.org/html/1705.03811)) VERIFIED.
- No peer-reviewed estimator-versus-slicer accuracy study found. Calibrate on own models.
- **Strength**: [PMC9230522](https://pmc.ncbi.nlm.nih.gov/articles/PMC9230522/) VERIFIED, XY/XZ/YZ MPa: PLA 21.7/9.6/15.5, PETG 19.3/14.3/16.5. [Prusament PETG sheet](https://cdn.shopify.com/s/files/1/1745/6181/files/PETG_TechSheet_ENG.pdf): yield 47/50/30 MPa and yield strain 5.1/5.1/2.5% (X/Y/Z), read from a garbled font and decoded by me, so INFERRED. [FFF PLA shear](https://link.springer.com/article/10.1007/s00170-020-06138-4): ~36 MPa flat vs ~18 upright, ABSTRACT-ONLY. Plan with Z = 0.4-0.75 of in-plane (INFERRED).

## 5. Fit and nesting

- [HYBBRID](https://perso.uclouvain.be/chia-tche.chang/resources/CGM11_paper.pdf) (10.1145/2019627.2019641) VERIFIED: within 1% of optimum in 98% of runs; PCA boxes reach that in <60% of cases; ~300 models in ~4 min. O'Rourke exact is O(n^3).
- Real volumes ([BBL profiles](https://github.com/bambulab/BambuStudio/tree/master/resources/profiles/BBL/machine)) VERIFIED: X1C excludes an 18x28 mm corner; H2D is 350x320x325 with each nozzle covering 325 mm in X. Test hull vertices against bed polygon minus exclusions, per extruder. Add brim and purge-tower margin.
- Nesting: [MaxRects](https://github.com/juj/RectangleBinPack) (author states public domain, VERIFIED README) for instant feedback; [sparrow](https://github.com/JeroenGar/sparrow) MIT, Rust, [arXiv 2509.13329](https://arxiv.org/abs/2509.13329) VERIFIED, best densities but benchmarked at 20 min x 3 threads. WASM build of sparrow not checked.

## 6. Optimisation

- Evidence favours beam search: modest width captures most of the gain (Chopper b=4; Wu b=10 vs 50; Han b=15). GA is slow (Gao). ILP is good on patches but slow (Filoscia). No MCTS evidence researched.
- Normalise every term to the unsplit model (Chopper's terms are unitless so one weight set works). Use hard infeasibility for unprintable or connector-less cuts.
- Show 3-5 non-dominated options (fewest parts / least support / best seams), not weight sliders (INFERRED).
- [Successive halving](https://ar5iv.labs.arxiv.org/html/1502.07943) VERIFIED: rounds of `floor(B/(|S|*ceil(log2 n)))`, drop the worse half. Adapted here: ~500 raster estimates -> 50 finer -> 5 sliced (INFERRED).

## 7. Connectors

Clearance is stated **per side** unless noted. Starting values are for 0.4 mm nozzle; always offer a calibration coupon.

| Item | Start value | Confidence / basis |
|---|---|---|
| PLA aligned pin, glued | 0.10-0.15 | Medium. Calibrated Ø35 fits reached mean 0.054 mm *diametral* ([Grgic 2023](https://mdpi.com/2227-9717/11/10/2810)) VERIFIED; starting value INFERRED |
| PLA sliding / removable | 0.15-0.25 | Medium-low, INFERRED |
| PETG | PLA + 0.05 | Low, FOLKLORE |
| ABS/ASA | PLA + 0.05, plus shrinkage scale | Low, FOLKLORE |
| TPU | 0.3 or slight interference | No data found |
| 0.2 mm nozzle | ~0.05 less | Low, no comparative data found |
| Print-in-place revolute | 0.2-0.3 | Medium. <0.05 fused; 0.15-0.25 lowest resistance, radial/diametral unclear ([Technologies 13:436](https://www.mdpi.com/2227-7080/13/10/436)) VERIFIED |
| Ball joint | 0.3-0.5 | FOLKLORE (Qidi) |
| Press fit, PETG | 0-0.1 diametral undersize | 0.2 undersize needed 583 N (Ø13) and 588 N (Ø26) ([Petrovic](https://scidar.kg.ac.rs/bitstream/123456789/21571/1/M33_MVM%20Petrovic.pdf)) VERIFIED; range INFERRED |
| Elephant foot | 0.15 compensation or 0.3-0.4 x 45° chamfer | Bambu 0.20 mm profile uses 0.15 (VERIFIED); chamfer FOLKLORE |

- Slicer defaults, VERIFIED source: PrusaSlicer (2.9.x source copy) and Bambu cut connectors both start at size 2.5 mm, depth ratio 3, snap bulge 15%, snap gap 30%; Bambu tolerance 0.1.
- **Holes**: PETG errors ~-4.9% at 4 mm and -33 to -61% at 1 mm ([study](https://mdpi.com/2673-4591/24/1/11), VERIFIED via fetch summary). Avoid functional holes <2 mm; keep pins >=4 mm (INFERRED).
- **Pins**: `F = n*tau*pi*d^2/4`. Pin printed upright shears along layers. With PLA 18 MPa and safety factor 3, a 5 mm upright pin holds ~118 N, flat (36 MPa) ~236 N (INFERRED arithmetic). Prefer separate pins printed lying down. Length 1.5-2 d each side; socket 0.3-0.5 mm deeper (FOLKLORE/INFERRED).
- **Anti-rotation**: two pins as far apart as possible, or one D/square key; make one pair asymmetric so parts cannot be swapped (INFERRED).
- **Snap fit** ([Bayer/Covestro guide](https://cdn.sparkfun.com/assets/home_page_posts/1/4/1/0/Plastic_Snap_fit_design.pdf)) VERIFIED: `y = C*eps*l^2/h`, C=0.67 constant section, 1.09 tapering to half thickness; repeated use 60% of the one-time strain; root radius >=0.38 mm. No PLA/PETG values in the guide. Start: PLA 1-1.5%, PETG 2% for beams lying in-plane; halve if layers cross the beam (INFERRED, low confidence).
- **Heat-set** ([SPIROL](https://uk.spirol.com/assets/files/ins-threaded-inserts-design-guide-uk.pdf)) VERIFIED: hole depth >= insert + 2 pitches; boss 2-3x insert diameter; M3 hole 3.99 +0.08 for one series. Accu M3 4.0 mm, wall 1.8 mm (ABSTRACT-ONLY). Hole depends on insert brand, so make it a table.
- **Screws, magnets**: no measured FDM source found. FOLKLORE start: pilot 0.8-0.85 d; magnet pocket +0.1-0.2 mm diametral, +0.1-0.2 depth, glued; enforce polarity marking.
- **Dovetails**: no source for an optimal angle; 10-15° per side is FOLKLORE. A press-reported study found C-joints best at 7 MPa, 15.8% of solid PLA (ABSTRACT-ONLY, press report). Treat unglued joints as alignment, not strength.
- **Glue**: CA [Permabond 102](https://permabond.com/wp-content/uploads/2025/11/102_TDS-1.pdf) VERIFIED: max gap 0.15 mm, 7-10 s fixture on ABS, substrate failure above 6 N/mm2. Keep flat CA faces at zero offset. PLA lap joints best at 0.2 mm bond line (10.1007/s40430-024-04995-8, ABSTRACT-ONLY, adhesive type not confirmed). Solvent-cement gap: no data found.

## 8. Purge economics (Bambu)

From [FlushVolCalc.cpp](https://github.com/bambulab/BambuStudio/blob/master/src/libslic3r/FlushVolCalc.cpp), Plater.cpp and PrintConfig.cpp (AGPL-3.0), VERIFIED:
```
lum = .30R + .59G + .11B                       (channels 0..1)
hs  = min(1.2, |S V (cosH, sinH)_to - S V (cosH, sinH)_from|)
if lum_to >= lum_from: L = 560*(lum_to-lum_from)^0.7
else: L = 80*(lum_from-lum_to); hs = min(.67*V_to + .33*V_from, hs)
H = 230*hs
flush = min(900, max(60, sqrt(H^2 + L^2 + H*L)) + minFlush)      [mm3]
minFlush = nozzle_volume - pi/4*d^2*cutRetraction                (retraction 0 unless enabled)
```
- Measured per-filament data overrides the formula where Studio has it. Support: from 700, to 230. Default matrix 280. Multiplier 1.0.
- nozzle_volume: X1C 107, P2S 110, X2D 92, H2D 130-148 mm3. Long retraction 18 mm saves 43 mm3 (10 mm on H2D: 24), off by default, with a stated clog risk. Load/unload 26-31 s each; H2D nozzle switch 5-5.6 s.
- Worked on X1C (INFERRED arithmetic): black -> white 667 mm3 = 0.83 g PLA; white -> black 187 mm3 = 0.23 g.
- Model (INFERRED): for each layer with k colours, changes ~ k-1 if the next layer starts with the last colour; `mass = density*multiplier*sum(flush)`; `time ~ changes*(52-59 s + flush time)`. Example: 2 colours on 300 layers, ~300 changes, mean 427 mm3 -> ~159 g and >4 h. Prime tower is extra.
- So cost follows **layers containing several colours**, not coloured area. A split pays only if it removes colours from layers. Recompute after re-orientation.
- H2D: two filaments on separate nozzles need little or no colour flush (INFERRED); split the third colour first.
- Flush into infill/object/support exists (VERIFIED setting); subtract the useful volume.
- Bambu wiki refused automated access (HTTP 402); not read. Source code used instead.

## 9. Not verified / gaps

- Chopper seam, fragility and symmetry formulas; its full timing table.
- Full texts of PackMerger, Herholz, Wang 2016, Wei, Song, CofiFab, DESIA, CurviSlicer (10.1145/3306346.3323022, not a splitter), the 2021 survey (10.1111/cgf.142660), Au 2012.
- Measured clearances for PETG/ABS/TPU and 0.2 mm nozzles; magnets, screws, dovetail angle, solvent-cement gap, PLA/PETG snap strain.
- Estimator-versus-slicer accuracy; MCTS; newer 2022-2026 work was searched only lightly.
- Any browser/WASM performance. DiskScissors needs a tet mesh; its dependencies and WASM build were not checked.
- Patents seen in search, not analysed: US10248740, US11203157, US9704262B2. Needs a legal check.

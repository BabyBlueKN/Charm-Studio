# V6.0 TwistLock handle and stamp attachment: independent engineering review

| | |
|---|---|
| Reviewed | PR 10, branch `codex/handle-v6-twistlock`, commit `eabb3f250c3b50b35477ad36df5f5523f69c172f` |
| Review date | 2026-12-13 |
| Scope | CAD solids, mechanism, tolerances, printability, durability, app and export integration |
| Evidence level | CAD measurement and engineering analysis only. **No part has been printed or tested.** Slicing used PrusaSlicer 2.7.2 as a stand-in, because the Bambu Studio download was blocked in this environment. |
| Boundaries respected | Nothing in the PR, the manufacturing standard or production code was changed. No print was started. |

## Decision

**REDESIGN REQUIRED BEFORE PRINTING** (V6.0 geometry as committed).

The TwistLock *concept* is sound, and I recommend keeping it:
- Both parts print without supports.
- Retention comes from a reverse-cone undercut, not from friction.
- Both orientations come from one entry position.
- No extra hardware is needed.

The committed *dimensions* fail two critical checks:

1. **The handle will sit proud of the stamp.** The 0.22 mm floor clearance is smaller than the sag of the 28–31 mm bridge that forms the recess ceiling. With thick bridges, it is used up before any sag at all.
2. **The lock's tolerance window is about 0.20 mm of combined radial error, and a nominal print already lands outside it.** Layer quantisation of the cone adds +0.086 mm of interference. That puts the nominal print past the leaf-strain limit before any random printer error is counted.

A retuned V6.1 is proposed below. It roughly doubles the error the lock can absorb and fixes the floor gap. After the V6.1 CAD is regenerated, it should go to **test coupons only** (plan in section 9). An optional process-gauge coupon pair could be printed now to measure real sag, staircase and elephant's foot on your printers. It needs your approval and does not qualify V6.0.

---

## 1. What was verified, and how

| Item | Method | Result |
|---|---|---|
| Exact solids | Loaded the compiled B-reps from `packages/kernel/src/occt/v6Parts.json` with OCP 7.9 / CadQuery 2.8; exact planar and vertical sections | Dimensions in section 2 |
| App equals reviewed solids | Handle volume 4417.832 mm³ and 35 mm coupon 3332.831 mm³, identical to `packages/kernel/test/twistLock.test.ts` | Same geometry |
| Spring path | Exact B-rep sweep of pad travel u(θ) at 16 angles; 2D contact model validated against it to 1e-4 mm | Section 4 |
| Tolerance | Contact model swept over combined radial error ±0.25, four PETG stiffnesses and three dimple depths, plus a layer-staircase model | Section 3 |
| Printability | My own layer-by-layer slicing of the exact solids (A1 PETG 0.16 for the handle; R23.5 stamp schedule), plus PrusaSlicer G-code analysis of both parts | Section 6 |
| App | `npm ci`, `tsc` exit 0; vitest on the twistLock, document, printopt and contours packages, 18 files and 209 tests passed; a probe test (scratch only, not committed) building real stamps | Section 8 |

Scripts and intermediate data are kept outside the repository and are not part of this review folder.

## 2. Nominal geometry, confirmed against the CAD

All values below match the exact solids. The coupon frame has its origin on the stamp rear face, with the stamp at z < 0.

| Parameter | Specified | Measured in CAD | Note |
|---|---|---|---|
| Stamp backing | 4.00 | 4.00 (coupon) | App: deboss 4.00; emboss raised to detail + 2.5 + 1.5 |
| Recess depth / remaining | 2.50 / 1.50 | 2.50 / 1.50 | Remaining web is exactly the minimum; no reserve |
| Recess opening / floor | Ø29.60 / Ø29.20 | Ø29.60, straight 0.42, tapering to Ø29.20 at 2.50 | |
| Handle base | Ø29.92 | Ø29.92 for z ≥ 0 | |
| Inserted depth | 2.28 | 2.28 | Pilot Ø29.30 from 0 to −0.42, taper to Ø28.72 at −2.28 |
| Base above backing | 3.70 | 3.70 | Total base 5.98 |
| Boss head / root | Ø11.00 / Ø6.60 | Ø10.96 at z −0.02, Ø6.60 at −2.50 | Reverse cone, 0.88 radial per axial mm |
| Boss across flats | 7.00 | 7.00 | One flat pair, normals on a diagonal |
| Radial pilot clearance | 0.15 | 0.15 | |
| Floor clearance | 0.22 | 0.22 | **Critical**, see 5.1 |
| Seating land | 0.16 | 0.16 (14.96 mm²) | Major, see 5.2 |
| Dimple depth | 0.16 | 0.16, R0.80 cups at 0/90/180/270 | |
| Spring | 20.8 × 1.72 × 3.88 | Span 20.8; y 5.86–7.58; z −2.28 to +1.60 | Channel 5.10–8.20, so the wall gap is 0.62 |
| Pad | — | R0.70, tip r 3.958; contact always at the lower corner, z −1.36 | |
| Grip / hole | 15.00 / Ø4.00 | 15.00 / Ø4.00 | |
| Locking rotation | ±45° | Entry at the flat diagonal; pockets 45° either side | Both orientations confirmed |
| Seat preload / crest travel | (0.185 / 0.345) | 0.185 / 0.345 | From the exact sweep |

## 3. Manufacturing tolerance (highest priority): FAIL

### 3.1 Error definition

The lock responds to one quantity: the combined radial interference error *e* at the pad contact. Positive *e* means tighter. It is the sum of:
- boss radius error at z −1.36 (external feature: tends oversize);
- pad-tip position error (a slot-like inner face: tends to stand proud, i.e. tighter);
- shrinkage: PLA 0.2–0.3 % and PETG 0.3–0.5 % move the pad about 0.015 inward and the boss about 0.015 outward, so net +0.01 to +0.03;
- XY ovality: ±0.03–0.05 on small features;
- printer-to-printer variation;
- **layer quantisation** (systematic, see 3.2).

Elephant's foot does not touch the pad or boss contact zone: contact is at build height 0.92 on the handle and 1.14 on the stamp. It acts on the stamp mouth and the land (section 5).

### 3.2 Systematic bias from the layer staircase

The 0.88 cone is printed as steps at mid-layer radii. The pad's 1:1 retreat adds its own step. Bias (always tighter):

| Stamp layers | Handle 0.16 | Handle 0.12 | Handle 0.08 |
|---|---|---|---|
| R23.5 schedule | **+0.086** | +0.066 | +0.046 |
| 0.16 | +0.070 | | |
| 0.12 | +0.069 | +0.063 | +0.029 |
| 0.08 | | | −0.005 |

The R23.5 schedule also puts the recess ceiling at 2.48, not 2.50.

### 3.3 Working window

The working window needs both of these:
- **Clamp ≥ 4 N.** Below that the seam opens under a light dough-release pull, and the lift-off moment drops under 60 N·mm.
- **Crest bending strain ≤ 2.0 % nominal** (about 3 % local with the sharp leaf ends). PETG yields at about 2.5–3 %.

| Design | Window in *e* | Width | Where a nominal print lands |
|---|---|---|---|
| V6.0 | −0.128 … +0.074 | 0.20 | **+0.086: outside.** Clamp 19 N, crest strain 2.06 % (≈3.1 % local) |
| V6.1 proposal | −0.055 … +0.224 (CAD centred for the bias) | 0.28 | +0.086: centred. Clamp 7.4 N, strain 1.59 % |

### 3.4 Results by per-part tolerance

Worst case is linear sum; RSS is the root-sum-square of the two parts. Both include the +0.086 bias. Full numbers are plotted in figure 8.

| Per-part tolerance | Interpretation | V6.0 worst / RSS | V6.1 worst / RSS |
|---|---|---|---|
| ±0.05 | diametral (±0.025 radial each) | FAIL (2.29 %) / FAIL | OK / OK |
| ±0.05 | radial | FAIL / FAIL | OK / OK |
| ±0.10 | diametral | FAIL (2.53 %) / FAIL | OK / OK |
| ±0.10 | radial | FAIL (clamp 5–33 N, 3.0 %) / FAIL | FAIL (2.6 N, 2.19 %) / borderline (4.0 N, 2.01 %) |
| ±0.15 | diametral | FAIL / FAIL | FAIL (3.8 N, 2.04 %) / OK |
| ±0.15 | radial | FAIL (0 N at the loose end) / FAIL | FAIL / FAIL |
| ±0.20 | diametral | FAIL / FAIL | FAIL (2.6 N, 2.19 %) / borderline |
| ±0.20 / ±0.25 | radial | FAIL (loose and over-strained) | FAIL |
| ±0.25 | diametral | FAIL (1.5–37 N, 3.25 %) | FAIL (1.4–13 N, 2.33 %) |

**What this means.**
- V6.0 does not tolerate even ±0.05 mm per part, because the staircase bias alone pushes the nominal print past the strain limit.
- At the loose end (e ≤ −0.185) the pads never reach the dimple floor, so the handle rattles.
- V6.1 tolerates about ±0.10 diametral per part worst case, or ±0.15 RSS.
- Neither design meets "no exceptional calibration" with no help at all. Section 9 adds a one-time **fit-selection** step: print three receiver offsets once per printer profile and keep the one that works. This removes the per-printer bias, and is a realistic answer to that requirement.

### 3.5 Axial stack (floor clearance)

| Case | Gap under handle tip |
|---|---|
| CAD | +0.22 |
| R23.5 schedule, thin bridge, no sag (ceiling 2.48) | +0.20 |
| …plus a typical 0.15 sag on a 28–31 mm PLA bridge | +0.05 |
| 0.24 layers with thick bridges (PrusaSlicer default: ceiling 2.40, 0.38 strand, underside 2.26) | **−0.02** |
| …plus 0.15 sag | **−0.17** |

A negative gap means the tip lands on the ceiling, the handle stands proud by that amount, and the seam opens (figure 8C). Warp is not a concern here: the stamp's rear face prints on the bed and is the flattest face in the system.

## 4. Locking mechanism

![Spring and dimple engagement](07_spring_dimple_engagement.png)

### 4.1 Path

| Step | What happens |
|---|---|
| Insertion | The flats face the pads, with 0.458 radial clearance. Zero spring force; insertion only needs the 0.44 tip lead-in. The angular entry window is about ±25° around the diagonal (pads free below −19.4°). |
| Locking turn | The pad touches the cone at −19.4° and climbs to the crest (u = 0.345) at −10° to −5.5°, then drops into the dimple at 0° (u = 0.185). Contact is always at the pad's lower corner, z −1.36. |
| Second orientation | Turning the other way from entry gives the 90° pocket. **Both orientations are confirmed.** |
| Over-rotation | The lobe side is a crest plateau from 5.5° to 84.4° with no restoring torque. A handle turned past the lock can stop at any angle there. It is still axially clamped (harder than when locked), but not indexed. |
| Withdrawal | Pulling makes the pads ride up the reverse cone, so the springs resist. The gap starts to open when the pull exceeds the clamp. Hard capture comes when the leaf reaches the wall after 0.49 mm of lift. To pass the Ø11 head a pad would need 1.54 mm of travel, so the handle cannot be pulled off. |

### 4.2 Numbers

Assumptions: PETG E = 1500 MPa (FDM), PLA E = 3500, μ = 0.2, fixed-fixed leaves, compliance of the 1.5 mm web included. These are CAD-nominal values; the printed-nominal column adds +0.086.

| Quantity | CAD nominal | Printed nominal | Range e ±0.2 | Comment |
|---|---|---|---|---|
| Insertion force | ≈0 | ≈0 | ≈0 | Pads clear |
| Spring pair stiffness | 105.3 N/mm | | | 52.7 N/mm per leaf |
| Spring preload, radial per pad | 9.7 N | 14.3 N | 0–20 N | |
| Axial clamp | 13.1 N (CLICK.md says 17.1, which ignores web compliance) | 19.2 N | 0–27 N | |
| Locking torque (climb to crest) | ≈185 N·mm | ≈215 | 65–330 | About 12 N at the rim with a fingertip |
| Breakaway / unlocking torque | ≈185 N·mm, of which only 70 is geometric | ≈215 | 40–330 | Friction-dominated |
| Spring beats friction (self-snap) | within ±3° of the dimple | | | Weak tactile capture |
| Axial pull to open the seam | 13 N | 19 N | 0–27 N | |
| Hard axial capture (wall) | ≈57 N frictionless, ≈75 N with μ | | | Leaf at 2.96 % strain (4.4 % local): permanent set |
| Max bending stress at crest | 24.7 MPa (2.47 % local strain with Kt 1.5) | 31 / 46 MPa | up to 39 / 58 MPa | PETG yield about 45–50 MPa |
| Safety factor vs yield, local | 1.35 | 1.08 | 0.85 | Below 1 means set on the first cycles |
| Sustained strain when stored locked | 0.88 % (1.3 % local) | 1.3 % | | PETG creep: expect 20–40 % clamp loss over months (estimate) |

### 4.3 Accidental unlocking and the hard-stop question

To unlock, the handle must be turned **backwards by at least 26°** (from 0° to −19.4°) against about 185 N·mm, or carried across the 70 N·mm crest into the region where the springs drive it open. Pulling on the handle cannot unlock it. Pressing adds μ·P·R of rim friction (about 60 N·mm extra at 20 N press), so turning *during* stamping is harder still. At nominal fit, accidental unlocking needs a deliberate twist.

The problem is the loose end of the window:
- at e = −0.15: clamp 2.5 N, release about 92 N·mm;
- at e = −0.2: zero clamp, the handle rattles, and only friction from contact pressure remains.

**A hard stop is not necessary.** Over-rotation only leads to the other lock, and unlocking needs reverse rotation. **The detent should be improved** so the lock position is unambiguous:
- deeper 0.25 dimple with R1.0 cup and R0.3 edge blends;
- the lobe-side flank of each dimple steeper than the entry flank. Every dimple has its entry flank toward a flat and its over-rotation flank toward a lobe, so this works for both orientations.

## 5. Flush seating

![Locked section](05_locked_section.png)
![Flush seat detail](06_flush_seat_detail.png)

### 5.1 Premature bottoming: FAIL (critical)

The handle can bottom on the recess ceiling before the land seats (3.5). The boss itself cannot bottom: its head is flush with the rear face, and the handle void clears it with a 0.30 roof gap. The tapered handle wall cannot bottom either: it has 0.24 radial clearance to the Ø29.20 floor.

### 5.2 Land and seam: risk major

| Check | Result |
|---|---|
| Bevel hidden | Yes. All tapers are inside the recess; the only visible line is the Ø29.92 edge on the flat rear face. |
| Intentional gap | None in CAD. |
| Contact area | 14.96 mm² nominal. At 50 N press + 13 N clamp, 4.2 MPa: fine for PLA and PETG. |
| Contact under eccentricity | The pilot allows 0.15 radial shift, which leaves 0.01 mm of land on the far side. Add base shrink (−0.06 radius) and the land can disappear, **showing a dark crescent of the mouth beside the handle**. |
| How the land is printed | Upright, the land is the first full-diameter layer above the pilot. It is a 0.31 step, so 74 % of a 0.42 line has nothing under it. The slicer prints it as an ordinary outer wall and does not flag it. **The handle's seating face is therefore its roughest face.** Expect 0.03–0.10 droop at the outer edge. |
| Seating pressure maintained | Yes, by the axial clamp, but only while clamp > 0 (e > −0.185). |
| Rocking | Lift-off moment = clamp × 14.9 mm: 195 N·mm nominal, about 10 N sideways at the grip top. 37 N·mm at e = −0.15; 0 at the loose end. |

**Correction.** Keep the overhang step about the same (≈0.32) but move width from clearance to land: **land 0.22 / pilot clearance 0.10** (base Ø30.04, pilot Ø29.40). That gives 21 mm² of contact and a minimum eccentric land of 0.12, at the same overhang. Test it against 0.16 / 0.15 on coupons. This only works if elephant's-foot compensation is on for the stamp (5.3).

### 5.3 Stamp mouth

The stamp mouth is the stamp's first layer. PrusaSlicer, with 0.06 elephant's-foot compensation, opened the first layer to r 14.85 (CAD 14.80), and the layers above printed at r 14.79. Without compensation, the mouth closes by an estimated 0.05–0.15, eating most of the pilot clearance. The release profile must carry this compensation.

## 6. Support-free printing

![Print orientation and unsupported regions](09_print_orientation_unsupported.png)

### Handle (upright, A1 PETG, 0.20 first layer then 0.16)

| Region | Finding |
|---|---|
| Layer count | 131 layers |
| Islands | None floating; every unsupported region is anchored |
| Land ring | z 2.28–2.44: 0.31 ring, 9.4 mm², 74 % of the line unsupported, printed as an outer wall (slicer path r 14.752, edge 14.962, layer below 14.652) |
| Channel roofs | z 4.84: two 1.8 × 19.5 mm bridges, slicer bridge direction 90°, longest strand 4.7. Fine. |
| Void roof | 45° cone closing at Ø3.6 by z 6.60, bridged, longest strand 6.2. Fine and hidden. |
| Grip hole crown | z 15.24–15.56: 1.15 wide. Cosmetic droop only. |
| Springs | The leaf-to-wall 0.62 gap survives in the toolpaths (no fusion). Pad inner edge prints at r 3.96–3.98 (CAD 3.958). |
| Layer direction | Each leaf bends in the XY plane, along its perimeters, which is good. Axial pull-out loads the leaves in bending, not across layers. The base-to-grip join is the weakest interlayer section, but it is lightly loaded. |

**Verdict: support-free PASS** (slicer stand-in). The quality of the seating face is unverified.

### Stamp (rear face on the bed, X2D PLA, R23.5 schedule)

| Region | Finding |
|---|---|
| Recess wall | Narrows upward by 0.2 over 2.08 (5.5°). Trivial. |
| Boss | Narrows upward, so it is self-supporting. It prints as a staircase (+0.07–0.09 interference); dimples survive about 0.157 deep. |
| Recess ceiling | One annular bridge, 610 mm², 58 % of its area spanning more than 20 mm. Slicer bridge direction 157°, longest strand 30.9–31.0 including anchors (28.3 geometric). With thick bridges the strands are 0.38 high. |

**Verdict: support-free PASS** for printability. The sag consequence is a critical functional failure, covered under flush seating.

Not available: Bambu Studio's own overhang and bridge heuristics. These results should be repeated in Bambu Studio with the real A1 and X2D profiles before coupons are printed.

## 7. Structural durability

| Failure mode | Assessment (estimate) |
|---|---|
| Boss separation | 33.8 mm² root, 1.7 MPa at 57 N. Negligible. |
| Boss-root cracking | A sharp internal corner at the floor (stress raiser). Low load. Minor. |
| 1.50 mm web | 7.2 MPa bending and 0.064 deflection at 17 N clamp; about 24 MPa at 57 N capture. PLA is fine short-term; sustained 7 MPa creeps slowly. Zero thickness reserve. Minor. |
| Spring fracture or set | Main durability risk. Local crest strain 2.5 % (CAD) to 3.1 % (printed nominal), and 3.9 % at the tight end. Major. |
| PETG creep when stored locked | 0.9–1.3 % sustained. Clamp loss of 20–40 % over months is expected. Major. |
| PLA in hot washing | PLA softens above about 55 °C. Hand-wash cool; never wash while assembled. Informational. |
| Dimple wear | All sliding runs over the pad's sharp lower corner and the sharp dimple edges. Expect 0.02–0.05 wear over 500–1000 cycles, roughly a 15–30 % torque drop. Major. |
| Grip or base separation | Interlayer at the neck; low stress. Minor. |
| Repeated torsion | Rim friction, low stress. Fine. |
| Off-axis pull | One pad rides higher and reaches the wall sooner. Local set possible. Covered by the wall-gap fix. |

**Cycle expectations.** These are engineering estimates, not test evidence. One attach-and-remove cycle passes each crest twice.

| Cycles | V6.0 at printed nominal | V6.0 tight end (e ≥ +0.1) | V6.1 proposal |
|---|---|---|---|
| 100 | Works; 5–15 % preload loss from set | Set on the first cycles; whitening at leaf ends possible | Works; under 5 % loss |
| 500 | 20–35 % torque loss from wear plus set; crack initiation at sharp leaf ends possible | Leaf-end cracking likely | 10–20 % loss |
| 1000 | Marginal | Likely failed | Plausible; must be shown by test |

## 8. Application and export integrity

| Check | Result | Evidence |
|---|---|---|
| Manufacturing defaults | Present | `twistLock` in `packages/defaults/src/index.ts`: diameter 29.92, opening 29.6, depth 2.5, base 5.98 |
| New-project creation | **Issue (major)** | `addCookieSet` makes V6 the default whenever a handle is included, and handles default *on* in TextEditor, ImportArtwork and CookieStudio. V6 printing is on hold per its own STANDARD.md, so every new project gets an unqualified handle. |
| Default text set | **FAIL (major)** | The default "Bánh quy" text set fails to build (`v6-fit`) with both the default and the pill backing |
| Stamp and handle generation | PASS | Built from the same compiled B-rep (volumes match) |
| Automatic placement | Minor | Circular `placeRecess` at the backing centroid; ignores where the artwork presses; angle fixed at 0 (fine for a round recess) |
| Backing growth | **Missing (major)** | The V6 path passes `recess: null`, so the backing is not padded to fit as the R23.5 path does. Smallest workable backing is an Ø33.92 clear circle (V5.1 needed 19 × 19). Ø28 disc fails; Ø32 and up pass. |
| Manual positioning | PASS | Validated; no fit gives an error (manual x = 18 throws, as the PR test checks) |
| Minimum remaining backing | PASS | Kernel checks backing − 2.5 − engraving depth ≥ minRemaining |
| Inspector | Fixed V6 text; dimensions locked by validation ("V6 uses a fixed circular mount") | |
| Serialization / migration | PASS | Schema 10 → 11 only bumps the version; saved projects keep their `standard`, so R23.x and legacy designs are preserved |
| STEP / STL / 3MF consistency | PASS (geometry) | Every export path uses the deserialized compiled B-rep that was reviewed here. No app-generated 3MF was sliced; **3MF slicing is unverified.** |
| Print orientation | PASS | Handle exported upright; stamp rear-face-down per the standard |
| Release gates | PASS | printopt marks V6 "Geometry only" |

## 9. Low-material coupon plan

### 9.0 Optional now: process gauges (needs your approval)

Two pieces, about 7 g. These do not qualify V6.0; they measure your printers.

- **G-S**: the existing V6.0 35 mm receiver coupon, about 4 g PLA on the X2D, R23.5 schedule, thin bridges. Measure:
  - ceiling height at 8 points with a depth micrometer;
  - mouth Ø with pin gauges, first layer and above;
  - boss head and flats with a micrometer.
- **G-H**: the V6.0 handle cut 1.0 mm above the land (no grip), about 3 g PETG on the A1, 0.16 layers. Measure:
  - land droop with a dial indicator on a surface plate;
  - pad-tip separation;
  - leaf-to-wall gaps with feeler gauges.

The measured sag, staircase and elephant's foot then replace my assumed values in the V6.1 CAD.

### 9.1 V6.1 qualification set (after the CAD is regenerated and re-audited)

| # | Piece | Material / printer | Variant | Purpose |
|---|---|---|---|---|
| R1 | Receiver coupon, 35 × 35 × 4 | PLA / X2D | Boss −0.08 radial | Loose end of the window |
| R2 | Receiver coupon | PLA / X2D | Nominal | Centre |
| R3 | Receiver coupon | PLA / X2D | Boss +0.08 radial | Tight end |
| R4 | Receiver coupon | PLA / X2D | Nominal, asymmetric dimple (steeper lobe-side flank) | Detent feel and over-rotation |
| H1 | Handle-base coupon with a stub grip, 8 mm tall with the Ø4 hole | PETG / A1 | Land 0.16 / pilot gap 0.15 | Baseline seat |
| H2 | Handle-base coupon | PETG / A1 | Land 0.22 / pilot gap 0.10 | Wider land, same overhang |

That is **six pieces, about 25 g** in total. Every handle mates with every receiver, giving 8 pairings and covering the combined error range −0.08 … +0.08 around the bias-centred nominal. If a second printer of the same model is in use, reprint R2 and H1 on it (two more pieces) to measure printer-to-printer variation.

**Print settings.** Use the active standard profiles at 100 % infill:
- Stamp: R23.5 schedule, or 0.12 in the boss zone if that variant is adopted; thin bridges at 18 mm/s, flow 0.9; elephant's-foot compensation on.
- Handle: 0.20 first layer then 0.16; elephant's-foot compensation per profile.

Label each piece with variant, printer and date, and record the sliced 3MF with its project hash.

### Measurements per pairing

| Measurement | Method | Proposed pass criterion |
|---|---|---|
| Dimensions | Pin gauges (mouth), micrometer (boss, flats), depth micrometer (ceiling, insert), feelers (wall gaps) | Recorded; staircase bias computed |
| Insertion | Drop in at the entry orientation | Seats under its own weight or ≤ 5 N |
| Locking and unlocking torque | 50 mm lever clamped to the stub grip, pulled with a 0–5 kg digital luggage scale; torque = F × 50 | Lock 80–300 N·mm; release 80–300 N·mm; a clear click |
| Over-rotation | Torque to leave the lock toward the lobe side | ≥ release torque (R4 target) |
| Axial | Pull on the Ø4 hole with the scale | Seam gap ≤ 0.05 at 5 N; no pull-off at 40 N |
| Flush gap | 0.05 feeler at 8 points; 10× loupe | 0.05 feeler must not enter anywhere |
| Rocking | 5 N sideways at the stub top; dial indicator on the opposite rim | Lift ≤ 0.03 mm |
| Cycles | 100 cycles by hand, measuring at 0, 10, 50 and 100. Best pairing continues to 500 and 1000. | Release ≥ 70 % of initial; no whitening or cracks; flush criterion still met |
| Creep | Store the best pairing locked for 7 days at room temperature (optionally 24 h at 40 °C) | Release ≥ 70 % of initial; flush criterion met |

Pass these, and the full handle and stamp (one each) become the prototype print.

## 10. Recommended corrections (V6.1)

![Recommended changes](10_recommended_v6_1_changes.png)

| # | Change | From → to | Justification | Manufacturing implication |
|---|---|---|---|---|
| 1 | Handle insert depth / floor gap | 2.28 / 0.22 → 1.90 / 0.60 | Survives a thick bridge (−0.24) plus 0.30 sag | Shorter pads (vertical part 0.54 instead of 0.92); contact plane unchanged |
| 2 | Leaf | 20.8 × 1.72 × 3.88 → 22.4 × 1.25 × 3.50 | Stiffness 105 → 29 N/mm; window 0.20 → 0.28 | Leaf ends move outward; check 0.6 mm channel-end walls against the Ø28.7 taper in CAD |
| 3 | Seat preload (CAD) | 0.185 → 0.225 | With the +0.086 bias, the print lands mid-window (≈0.31) | Bias depends on stamp layers; fix the layer setting or the fit offset |
| 4 | Dimple / cup | 0.16 / R0.80 → 0.25 / R1.00, R0.3 edge blends; lobe-side flank steeper (R4 variant) | Clearer detent; less edge wear | Dimple still prints as walls |
| 5 | Pad | R0.70, sharp lower corner → R0.90 with an R0.3 toroidal lower edge | Ends knife-edge contact | Overhang ≤ 45° on the blend |
| 6 | Wall gap | 0.62 → 0.80 | Wall stop at 2.4 % instead of 3.0 % strain | Slightly wider channel |
| 7 | Leaf-end fillets | none → R1.0 | Kt about 1.5 → 1.2 | None |
| 8 | Land / pilot clearance | 0.16 / 0.15 → test 0.22 / 0.10 | Eccentric land 0.01 → 0.12 at the same 0.32 step | Needs elephant's-foot compensation on the stamp |
| 9 | Stamp boss-zone layers, ceiling | R23.5 schedule, thick bridges allowed → fixed 0.12 in 0–2.5 (or bias built into CAD); thin bridges, 0.20 bridge layer | Predictable staircase; less sag | Profile change: a standard change under AGENTS.md |
| 10 | Fit offset | none → per-printer receiver offset (−0.08 / 0 / +0.08), chosen once from coupons | Absorbs printer bias without precise calibration | App option plus standard text |
| 11 | App | — | Keep R23.5 + V5.1 as the default until V6 qualifies, or grow the backing under V6 as the R23.5 path does; make the "needs Ø34 clear" failure a guided message | Fixes broken default text projects |

V6.1 estimates (nominal print, μ 0.2):

| Quantity | V6.1 estimate | V6.0 for comparison |
|---|---|---|
| Clamp | ≈7.4 N | 19 N |
| Release torque | ≈85 N·mm (≈35 geometric) | 215 N·mm |
| Crest strain | 1.6 %, ≈1.9 % with fillets | 2.1 %, ≈3.1 % local |
| Lift-off moment | ≈110 N·mm | |

V6.1 deliberately trades peak holding force for a fit that keeps working across printers. If the coupons show 85 N·mm is too easy to turn, raise leaf h to 1.30 (≈125 N·mm, window about 0.25).

## 11. Alternatives considered

| Design | Forgiving fit | Tight, reversible lock | Flush seat | Support-free | Simplicity | Verdict |
|---|---|---|---|---|---|---|
| V6.0 as committed | Poor (0.20 window, biased) | Good when in window; rattles or over-strains outside | Fails (floor gap) | Yes | Good | Redesign |
| **V6.1 retune (recommended)** | Fair (0.28 window plus fit selection) | Good; undercut capture is independent of friction | Yes with the 0.60 floor gap | Yes | Same part count and concept | Proceed to coupons |
| Rigid bayonet with a ramp (lugs under a mouth lip) | Poor: preload comes from axial interference of rigid parts (layer ±0.05–0.1) | Built-in hard stop, but rattles or jams without an added compliant element | Yes | Yes. The lip prints on the bed; lugs print on the handle tip. | Simple geometry, but needs a spring element to be forgiving, which brings back V6's problem in another form | Not better |
| V5.1 square socket (current standard) | Good | Not a twist lock; relies on the press fit | Yes | Yes | Simplest | Keep as the shipping default until V6.1 qualifies |

The V6 idea of turning a radial spring into an axial clamp through a reverse cone is the right one. Its weakness is that only a few tenths of a millimetre of spring travel must absorb all radial print error. V6.1 widens that budget. A larger redesign is not justified until coupons show whether the widened budget is enough.

## 12. Verification matrix

| Requirement | Result | Evidence | Risk | Recommended correction |
|---|---|---|---|---|
| Manufacturing tolerance | **FAIL** | Window 0.20 mm combined radial; nominal print at +0.086 is outside (strain 2.06 %); fails ±0.05 per part (3.3–3.4, fig 8) | **Critical** | V6.1 leaf and preload (#2, #3), stamp layer control (#9), fit-offset receivers (#10) |
| Insertion | PASS (analysis) | 0.458 pad clearance at entry, ±25° entry window, 0.44 lead-in, zero spring force (4.1, fig 4) | Minor | None; confirm on coupons |
| Locking engagement | **FAIL** | Both orientations confirmed nominally; no preload at e ≤ −0.185; spring beats friction only within ±3°; 79° indifferent plateau past the lock (4.1, fig 7) | Major | Deeper dimple, blends, asymmetric flank (#4, #5); no hard stop needed |
| Accidental unlocking | UNVERIFIED | Needs ≥ 26° reverse turn against ≈185 N·mm nominal (only 70 geometric); 40–92 N·mm at the loose end (4.3) | Major | Window fix (#2, #3); torque test per section 9 |
| Intentional removal | PASS (analysis) | 185 N·mm nominal, ≤ 330 at the tight end, about 12–22 N fingertip force at the rim | Minor | Confirm 80–300 N·mm on coupons |
| Flush seating | **FAIL** | Floor gap 0.22 against bridge sag and thick bridges: +0.05 to −0.17 (3.5, fig 8C); handle sits proud | **Critical** | Floor gap 0.60 (#1); thin bridges (#9) |
| Rocking resistance | UNVERIFIED | Lift-off 195 N·mm nominal (about 10 N side load), 37 N·mm at e = −0.15, 0 at the loose end; eccentric land down to 0.01 (5.2) | Major | Land 0.22 / gap 0.10 (#8); window fix |
| Support-free handle | PASS (slicer stand-in) | No floating islands; short bridges; land ring 0.31 printed as an outer wall, 74 % unsupported (6, fig 9) | Minor (seating-face quality: Major, see Flush seating) | Same-step land variant (#8); repeat in Bambu Studio |
| Support-free stamp | PASS (slicer stand-in) | Self-supporting boss; one 610 mm² ceiling bridge, longest strand 28–31 mm (6, fig 9) | Function risk carried under Flush seating | Thin bridges; floor gap 0.60 |
| Spring durability | **FAIL** | Local crest strain 2.5–3.9 %; wall stop at 3.0 %; sharp leaf ends; sustained 0.9–1.3 % when stored locked (4.2, 7) | Major | Leaf, wall and fillets (#2, #6, #7); cycle and creep tests |
| Backing strength | PASS (analysis) | Web 7.2 MPa at clamp, about 24 MPa at capture; boss root 1.7 MPa; kernel enforces the 1.5 minimum (7, 8) | Minor (zero reserve) | None required |
| Application integration | **FAIL** | Default text set fails `v6-fit`; V6 forced as the default while printing is on hold; no backing growth; Ø33.92 minimum footprint (8) | Major | Item #11 |
| Export accuracy | PASS (geometry) | Exports use the same compiled B-rep; volumes match the app tests. 3MF slicing unverified (8). | Informational | Slice the app-exported 3MF in Bambu Studio before coupons |

## 13. Issue register

| ID | Severity | Issue |
|---|---|---|
| C1 | Critical | Floor clearance 0.22 is used up by ceiling-bridge sag or a thick bridge, so the handle sits proud. |
| C2 | Critical | Lock window about 0.20 mm; a nominal print is outside it because of the +0.086 staircase bias. |
| M1 | Major | The seating face is a 74 %-unsupported overhang ring; the eccentric land can drop to 0.01 and show a crescent gap. |
| M2 | Major | The wall stop at 0.62 allows 3.0 % strain, so overload sets the leaves. |
| M3 | Major | The detent is friction-dominated (70 of 185 N·mm geometric), captures only within ±3°, and has a 79° indifferent plateau. |
| M4 | Major | PETG relaxation under sustained seat strain; PLA web creep. |
| M5 | Major | All contact runs over a sharp pad corner and sharp dimple edges, so wear reduces torque. |
| M6 | Major | App: default text sets fail, V6 is the default while unqualified, no backing growth, Ø34 minimum footprint. |
| m1 | Minor | Placement ignores the pressing centroid. |
| m2 | Minor | The 1.50 web has zero reserve. |
| m3 | Minor | Sharp leaf ends (Kt about 1.5). |
| m4 | Minor | Grip-hole crown droop (cosmetic). |
| m5 | Minor | The CLICK audit leaves out web compliance, staircase bias and bridge sag, so its numbers are optimistic. They are self-checks, not verification. |
| i1 | Informational | Bambu Studio was unavailable; PrusaSlicer 2.7.2 was used as the stand-in slicer. |
| i2 | Informational | No physical evidence exists. All forces, torques and cycle lives above are estimates. |
| i3 | Informational | The V6.0 STANDARD.md correctly holds printing; this review agrees. |

## Figures

1. [Exploded assembly](01_exploded_assembly.png)
2. [Stamp recess and boss from above](02_stamp_recess_top.png)
3. [Handle underside and springs](03_handle_underside.png)
4. [Insertion section](04_insertion_section.png)
5. [Locked section](05_locked_section.png)
6. [Flush seat detail](06_flush_seat_detail.png)
7. [Spring and dimple engagement](07_spring_dimple_engagement.png)
8. [Worst-case tolerance](08_worst_case_tolerance.png)
9. [Print orientation and unsupported regions](09_print_orientation_unsupported.png)
10. [Recommended V6.1 changes (schematic)](10_recommended_v6_1_changes.png)

Figures 1–9 are drawn from the exact CAD. Deflected pad positions are true scale unless a label says otherwise, and sag and droop curves are marked as illustrative. Figure 10 is a schematic.

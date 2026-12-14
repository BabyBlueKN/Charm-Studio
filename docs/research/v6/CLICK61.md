# V6.1 TwistLock design note · 13 December 2026

The owner asked for this redesign after the [independent V6.0 review](../../review/v6-twistlock/REVIEW.md). The dimensions are in the [V6.1 supplement](../../../reference/charm-cookie-cutter/V6.1/STANDARD.md). Everything here is CAD, a contact model or a stand-in slicer. **Nothing has been printed or tested.**

![V6.1 CAD verification](click61-verification.png)

## What changed from V6.0, and why

| Item | V6.0 | V6.1 | Review finding it answers |
|---|---|---|---|
| Insert / floor clearance | 2.28 / 0.22 | 1.96 / 0.54 | Bridge sag or a thick bridge used up the 0.22, so the handle stood proud (critical) |
| Seat face height | on a layer boundary by chance | on layer boundary 11 by design (0.20 + 11 × 0.16) | Off-boundary seats move the contact on the cone |
| Leaf | 20.8 × 1.72 × 3.88, sharp ends | 21.8 × 1.40 × 3.56, R0.38 / R0.28 end rounds | Stiffness 105 → 45 N/mm widens the fit window |
| Wall stop gap | 0.62 | 0.66 | Lower strain at the stop |
| Dimples | R0.80, 0.16 deep, sharp lips | R1.00, 0.20 deep, R0.30 lip blends | Clearer detent, less lip wear |
| Followers | R0.70, sharp lower corner | R0.90, R0.30 rounded lower edge | No knife-edge contact |
| Preload (CAD) | 0.185 | 0.165 | Puts a nominal print (+0.086 staircase bias) near the window centre |
| Land / pilot clearance | 0.16 / 0.15 | 0.20 / 0.12 | Wider seat at the same 0.32 printed step |
| App | V6.0 failed on thin artwork | backing grows under the Ø34 clear area | Default text sets lost the handle |

Where V6.1 differs from the review's first-order proposal, the reasons are these.

- **Leaf 1.40, not 1.25.** It keeps the clamp at or above 4 N at the loose end with the shorter 21.8 leaf, which is what fits the channel corners with at least 1 mm of wall.
- **Dimple 0.20, not 0.25.** A deeper dimple raised the strain at the tight end past 2 %.
- **Land 0.20 / 0.12, not 0.22 / 0.10.** It keeps 0.12 of pilot clearance for the stamp mouth's first-layer variation. The coupons should still try 0.22 / 0.10.
- **Floor clearance 0.54, not 0.60.** A 1.90 insert prints at 1.96 on the A1 0.16 schedule anyway. The CAD now states what prints.

## Fit window (contact model, μ 0.2, E 1500 MPa)

The criteria are the review's: clamp ≥ 4 N and crest bending strain ≤ 2 %.

| *e* | Seat *u* | Crest *u* | Clamp | Release, geometric | Release, total | Over-rotation, geometric | Strain |
|---|---|---|---|---|---|---|---|
| −0.05 | 0.105 | 0.305 | 3.7 N | 13.4 N·mm | 61 N·mm | 18.0 N·mm | 1.08 % |
| −0.04 | 0.115 | 0.315 | 4.1 N | 14.3 | 64 | 18.9 | 1.11 % |
| 0.00 | 0.155 | 0.355 | 5.5 N | 18.3 | 74 | 22.9 | 1.26 % |
| **+0.086** | 0.241 | 0.441 | **8.5 N** | 28.8 | **98** | 32.7 | **1.56 %** |
| +0.15 | 0.305 | 0.505 | 10.7 N | 37.6 | 117 | 40.9 | 1.79 % |
| +0.21 | 0.365 | 0.565 | 12.8 N | 46.6 | 135 | 48.8 | 2.00 % |

**The honest trade-off.** The window is 0.25 wide, against 0.20 for V6.0, and it is centred on a nominal print. To get that, V6.1 holds less firmly: about 98 N·mm to release at nominal, where V6.0 needed about 215 N·mm. The geometric detent part is only about 29 N·mm, so the rest depends on friction. If the coupons show that this turns too easily, the lever is the leaf thickness. With the model, 1.50 gives about 119 N·mm at nominal, but the window narrows to −0.06 … +0.17 (0.23 wide). The per-printer fit-offset receivers from the review remain the calibration tool. No geometry removes the need for a one-time fit check per printer.

## Verification done

| Check | Result |
|---|---|
| [CAD audit](click61-audit.json) | Stamp and free handle valid single solids. Floor 0.54, seat on layer 11, web 1.50, wall at leaf corner 1.037, land 18.7 mm². Seated with no interference at 0/90/180/270° and interfering when lifted 0.05. Diagonal entry clear. Leaf meets the wall at the 0.66 stop. |
| Boss accuracy | Exact B-rep: cone, flats and pockets with filleted lips. Mean deviation from the design sections 0.0008 (largest 0.022, at the inclined fillets). The earlier spline loft was abandoned: it was exact at its sections but up to 0.36 off between them. |
| [CAD interference sweep](click61-sweep.json) | Pad travel from exact boolean bisection agrees with the contact model within 0.021 (seat 0.156 vs 0.155; crest 0.306 vs 0.319). |
| Stand-in slicing (PrusaSlicer 0.16 PETG and 0.24 PLA, the review's profiles, supports off) | Handle 129 layers. Leaf-to-wall gap prints at 0.656 (no fusion). Pad tip at r 3.94 (CAD 3.938). Seat at 1.96 as designed. Land step 0.32. Stamp: dimples survive about 0.17–0.19 deep. Ceiling 2.40 on uniform 0.24 layers. |
| Layer analysis on the B-rep | Every overhang region anchored: the land ring, two 1.76 × 20.7 channel roofs, the Ø3.6 void roof and the grip-hole crown. None floating. |
| Staircase bias | +0.086 with the R23.5 stamp schedule and A1 0.16, the same as V6.0. +0.106 on A1 0.12, which is not allowed for V6.1. |

## Not done

- Bambu Studio slicing with the real A1 and X2D profiles; it is not installed in this environment.
- Any print, fit, torque, pull, rocking, cycle or creep measurement.
- FEA of the leaves. The strain figures are beam theory with fillets ignored.
- The asymmetric-dimple variant (review coupon R4).

## Reproduce

```bash
python packages/kernel/research/v6/compile_click61.py
```
```bash
python packages/kernel/research/v6/click61_check.py
```
```bash
python packages/kernel/research/v6/click61_sweep.py
```

Run them with CadQuery 2.8 and shapely 2.2. The window table comes from `click61_model.mech(base_params(), e)`.

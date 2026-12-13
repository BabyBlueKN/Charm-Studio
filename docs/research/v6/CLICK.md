# V6 · Reversible dimple study

**Decision — geometry review only.** A pair of integral PETG leaf springs engages four open, rounded scallops on the tapered PLA boss. The flat outer rim sets seating height. A centered seat now clears the ±0.10 mm radial combinations that blocked or opened the earlier rigid taper. The wider design, narrow rim, torque spread and bridge risks require owner review before prototype slicing.

![Indexing sequence](click-path.png)

From the back of upright artwork, enter on the 45° diagonal. Turn clockwise 45° for horizontal or counterclockwise 45° for vertical. The two pads spread, ride over the crest and relax into the opposed pockets while still loaded. To remove, unload and turn back to the original diagonal before lifting. Pulling straight loads the reverse cone. Each spring has a backing wall that limits outward travel. This is a reversible detent with no separate rotational end stop. Continued deliberate rotation can pass the detent. Do not treat it as a positive safety latch.

![Section through the active pads](click-section.png)

## What changed

- The original conical seat coupled radial error directly to height. Here the outer skirt has a short straight pilot with 0.15 clearance per side and a relieved taper below. A 0.16 wide flat lip sits on the backing at Z0 with a vertical outside edge. No exposed bevel. A 0.31 radial print step returns. This narrower bearing is a deliberate compromise and must be checked for curling and crushing. Nominal seat area is about 15 mm². Centered radial tolerances are distinct from eccentricity, tilt and warp. At the loose mouth limit only 0.06 of radial bearing remains. Lateral displacement could remove contact on one side.
- The Ø11 to Ø6.60 boss has two flats 7.00 apart. Four R0.80 open channels follow the reverse cone, each 0.16 deep radially. They are open dimples rather than blind holes so the contours can print rear down. Rounded R0.70 pads on two 20.8 × 1.72 × 3.88 leaves flex laterally. The active contact lies 1.36 below the rear. In section the pad changes slope there, so local pressure and wear need measurement. No independently assembled parts or hardware.
- Increasing the boss and spring span moves the handle from Ø23 to Ø29.92 and the base from 1.65 to 3.70 high above the backing. This test coupon is 35 square. The PETG volume increases from about 2.29 to 4.42 cm³. The 15 grip, Ø4 circular hole, 4 backing, 2.50 recess and 1.50 remaining web are unchanged. Recheck the larger sweep and receiver clearances for every stamp before adoption. Do not change artwork or scale hardware to fit.
- The earlier Ø10 trial and a narrower 6.4 flat spacing gave insufficient modeled resistance. Initial analysis used an incorrect pocket rotation sign. OCCT tests on either side of contact exposed that error. With the corrected transform, the 6.4 spacing gave about 39 N·mm at nominal. The wider flats and revised spring and pocket geometry here retain enough cone surface before the pocket. The earlier prediction is superseded.

![Free and installed CAD views](click.png)

## Evidence

[Audit](click-audit.json) · [1,448 motion samples](click-motion.csv) · [Model](../../../packages/kernel/research/v6/click_fit.py) · [Parameters](../../../packages/defaults/research/v6-click.json)

Self-review. The free handle, deformed proxy and coupon passed the existing OCCT validity, self-intersection, single-solid and tessellation checks. The 0.243 mm³ unflexed overlap at lock is intentional. The loaded model prescribes fixed-end cubic spring displacement, not a solved nonlinear deformation. Sampled rigid intersections cleared on entry, in both turn directions and at the indexed positions. At selected turn angles a pad 0.003 beyond estimated travel clears, and retracting it 0.02 from the estimate produces contact when engaged. The analytical pad envelope is sampled at 0.25° through 45°, symmetric in both directions and at opposite indices. Reverse is the same path without hysteresis. A finer 0.05° sweep checks the release peak.

Nominal spring travel is 0.345 at the crest and 0.185 seated. The backing wall starts at 0.62. A 0.65 trial interfered with that wall, a 0.61 trial cleared. Even prescribing 0.62 outward displacement, a 1.00 straight lift intersects each of the three boss variants. This establishes geometric obstruction only. It does not prove a spring survives forced lift or establish a pull-off force.

| Boss radial deviation | Modeled clamp | Peak nominal bending | Frictionless release estimate, 0.25° |
|---|---:|---:|---:|
| −0.10 mm | 7.88 N | 17.5 MPa | 40.3 N·mm |
| Nominal | 17.14 N | 24.7 MPa | 70.5 N·mm |
| +0.10 mm | 26.41 N | 31.8 MPa | 105.9 N·mm |

Each case was combined with −0.10, 0 and +0.10 mouth radius deviations. The axial gap is zero by construction and all nine prescribed equilibrium positions have contact and no unintended solid overlap. Boss radius, flat half-width and pocket location shift together. Pocket depth, first layer, PETG dimensional error and axial error do not vary independently here. No claim of interchangeability on physical machines.

The two-beam estimate uses k = 32 E b h³/L³, with b the axial height and h the bending thickness. At assumed E = 1,500 MPa, k = 105.31 N/mm. Draw is k times travel times 0.88 cone slope. Peak stress is 12 E h times travel divided by L² before root concentration. Torque follows the change of stored energy per radian. Backlash, snap feel and fatigue are unmeasured. The 25 MPa short-term stress screen is exceeded at the tight end. With effective modulus 800 MPa and loose boss, release resistance falls to about 22 N·mm, below the proposed 40 N·mm disturbance screen. At 2,000 MPa and tight boss the peak estimate is about 42 MPa. The design does not pass the full assumed range.

Friction can raise intentional release torque considerably. The audit adds a simple sliding estimate for both seat and boss using common assumed coefficients from 0.10 to 0.30. At nominal and 0.20 the result is roughly 0.185 N·m, just over the provisional 0.18 usability limit. Tight examples could exceed 0.30 N·m. Measure breakaway both clean and wet. Reject difficult release, excessive play or preload loss. Do not force the joint.

## Print and approval boundary

The target remains no removable supports. A1 0.4 Generic PETG socket down, X2D AUX 0.4 PLA Basic rear down, 100% infill. No supports are modeled. PETG leaves begin directly on the bed. Chamfered spring channel roofs end in 2.14 spans, socket roof in 3.80. Inspect the intersections of those roofs, 0.62 leaf slots, 0.31 rim step, first-layer flare, Ø4 hole crown, sag, stringing and fused springs. The larger stamp recess is the principal bridge risk. The radial roof span reaches about 11.5 and a chord grazing the boss can exceed 28. Validate actual first closure paths and surface flatness. Reject isolated runs or sag into the 0.22 floor gap. Verify the dimples survive layer quantization. The internal channels also require cleaning and retained-debris checks.

No manufacturing files, native profile check, slicing, physical qualification, application changes or standard revision. If approved, first slice a shortened grip-free pair, check actual bridge anchoring, then cross-fit measured coupons. Reuse the [load and cycle plan](README.md) with both orientations, ±1° backlash screening, ≤0.05 gap, pull, torque, wash, dwell and 100/500 cycles. Keep P1 gates open.

Run `python -B packages/kernel/research/v6/click_check.py` then `python -B packages/kernel/research/v6/click_views.py` with the study environment. Review dimensions before reusing drawing annotations.

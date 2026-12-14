# V7 WedgeLock design note · 14 December 2026

Standard: [V7](../../../reference/charm-cookie-cutter/V7/STANDARD.md). Figure: [wedge-sheet.png](wedge-sheet.png). Audit: [wedge-audit.json](wedge-audit.json).

## Why V7

The owner found V6.1 too thick (3.70 above the stamp, 18.7 grip top) and over-engineered for a handle that is usually installed once. Two concepts were sketched within the Ø15 × 2.5 recess limit: a quarter-turn wedge lock and a snap-in plug. The plug was rejected: a 2.5 deep recess is too short for snap fingers, so they would reach up into the handle with slots and a hidden groove, bend across the layers and need higher print precision. The owner chose the wedge lock and asked that it tighten progressively toward 45°, and declined a central support boss (the Ø15 floor bridge is short, and the handle presses through the cone rim, not the floor).

## How it works

The lugs drop through the windows on the diagonal. Turning brings the crush ribs under the tab ramps, which fall 0.36 toward the stop, so crush, and therefore clamp, rises with the angle until the lug hits the stop at 45°. Print error only shifts the angle where the ribs start to bite. The ramp slope (4.0°) is below the PETG-on-PLA friction angle (about 14° at μ 0.25), so it is self-locking. The ramp reaction pulls the 45° seat cone down, which centres the handle and closes the flush edge.

## Geometry checks (wedge_check.py)

- Recess Ø15.00 × 2.50; web 1.50; floor gap 0.38.
- Interference with the exact solids: 0 mm³ at the 45° entry and at 30°; 0.005 mm³ at 15° from the lock; 0.040 mm³ at both locks, all on the ribs.
- Lug top and rib top on 0.20 + 0.16 layer boundaries.
- Handle 15.00 wide × 17.22 tall, 1346.03 mm³, one valid solid.

## Estimates

Clamp at the stop 8 / 31 / 58 N for loose / nominal / tight prints, rising monotonically with angle. Rib crush is modelled as 55 MPa flow stress on a 0.80 triangular rib. Not measured.

## Stand-in slice (PrusaSlicer 2.7.2, 0.20 + 0.16, 100 %, no supports)

| Part | Time | Filament | Layers |
|---|---|---|---|
| V7 handle | 18 min 29 s | 574 mm | 107 |
| V6.1 handle | 48 min 9 s | 1819 mm | 129 |
| V7 stamp coupon | 50 min 34 s | 3380 mm | 43 |
| V6.1 stamp coupon | 48 min 47 s | 2944 mm | 43 |

The stamp coupons are different sizes, so only the handle rows compare like for like. This is not a Bambu Studio or P1 slice.

## Open

Bambu Studio slicing, the coupon check and all physical measurements.

# DuoLock geometry (R23.5 section 3)

The latch that joins a stamp to its cutter: two per set, each with a lever, a receiver, two pin halves and a clip. **CAD only. Nothing has been printed, assembled or load tested, and no fit is qualified.**

**Open hold:** the clip's Ø3.20 inside cannot pass rigidly over the pin's Ø4.85 shoulder (1.65 mm too small), and its 1.60 mm opening must also spread to pass the Ø3.00 groove sideways. A seated CAD fit does not prove assembly. Try the split halves and the clip on a coupon first, and do not force the clip.

| File | What it is |
|---|---|
| `packages/defaults/research/duolock.json` | Every number |
| `packages/kernel/research/duolock/lock.py` | CadQuery parts, groove tool, straight-edge stamp and cutter |
| `packages/kernel/research/duolock/audit.py` | Writes `audit.json` here |
| `packages/kernel/research/duolock/compile.py` | Writes `duolockParts.json` for the app |
| `packages/contours/src/locks.ts` | Where the two locks go, and the ear's plan |
| `packages/kernel/src/occt/duolock.ts` | Grooves in a stamp, ears and holes on a cutter |

## Parts and how they print

| Part | Per set | Lies | Footprint × height (mm) |
|---|---:|---|---|
| Lever | 2 | top face down | 22.60 × 7.80 × 3.90 |
| Receiver | 2 | on its side, the end nearest the stamp's edge down | 10.01 × 11.10 × 7.40 |
| Pin half | 4 | split face down | 7.40 × 10.15 × 3.70 |
| Clip | 2 | flat | 6.49 × 7.00 × 1.25 |

## What the audit found (rigid, nominal)

- All parts and the groove tool are valid single solids. No two fixed parts overlap.
- Locked (0°) and parked (90°): no overlap at all. Full sweep, 361 poses at 0.25°: no unintended collision.
- Intended cam overlap, only at the dimple: 0.20 mm deep on the receiver's crest (5.75° to 37.5°) and 0.35 mm on the flat lip (37.25° to 86.25°). The lever has 0.13 mm of free height under the receiver's roof, so the jaw must flex 0.07 mm. The dimple meets the lip at the bore's square edge. Snagging and wear there need a printed test.
- The receiver slides in, the joined pin goes in from the lever side, the clip has a clear way in under the ear, and the stamp lifts out with the levers parked.
- Groove in a 4.00 mm backing leaves 1.95 mm. At least 1.50 mm must stay, so the thinnest backing is 3.55 mm, plus the engraving depth when the stamp is engraved.

## Choices where the standard is incomplete or disagrees with itself

1. **The receiver keeps its cam channel.** Section 3 removes the swept channel from the cutter's lip. It also asks for 0.20 mm cam interference in the receiver, which exists only at the crest of the source's channel. Without the channel the dimple would have to pass through 1.40 mm of solid jaw with 0.13 mm of free height, and would sit 11.3 mm³ inside it when locked. The cutter's lip has no track, seat or ramp.
2. **Dimple tip Ø2.65, lever underside 1.15 above the pressing face, Ø6.30 to Ø7.50 boss under the hub (0.12 clear), rail lead-in:** not in R23.5, taken from the R23.3 source. The dimple is 1.50 high measured from the lever's underside.
3. **The ear is flat and 3.00 mm thick over its whole outline.** The lip rises from 2.50 to 4.00 mm inside that outline, which would leave an uneven bearing and block the clip. The ear stops 0.05 mm before the cutter's wall, so the 2.00 mm wall, the bore and the blade do not change. The ear's plan is the source's hull, with a Ø10.60 ear and a Ø7 pad.
4. **Clip height:** centred in what the groove leaves, 0.05 mm below the ear and 0.05 mm above the shoulder. Its ends are rounded 0.10 mm.
5. **Receiver corners on outward curves.** The receiver's 11.10 mm wide base goes down into the cutter. On a curve its square corners would pass the stamp's edge and touch the bore. The whole lock is moved inward by up to 0.50 mm so the corners keep at least 0.20 mm to the bore. The part does not change. Edges curving tighter than about 18 mm radius are refused.
6. **Wall around a groove:** 1.50 mm at the sides and the end, the same as the least thickness under it.
7. **Parking hole near an inward curve:** the Ø7 pad may run into the cutter's solid wall. The hole itself keeps 0.50 mm from it.
8. **Handle clearance:** 1.0 mm between the handle's circle and the receiver or the lever anywhere in its sweep. Two locks also keep 1.0 mm apart.
9. **Spacing:** the two sites must be at least half the stamp's longest side apart. Of all pairs that fit, the one farthest apart with the handle nearest the line between them wins, and flatter edges are preferred.
10. **One hand only.** The standard shows no mirrored lock. The lever is symmetrical but the receiver is not, so a mirrored lock would need a second receiver and parts would no longer be interchangeable. Every outline tried at 65 mm or more got two sites without it.
11. **Hole walls are 96 flats around the true circle** on the cutter, as all its other curves are flats. Nowhere smaller than Ø5.20 and Ø4.15, at most 0.003 mm larger.

## Where the two locks go

With a Ø15 handle on the balance point (backings include their margin):

| Outline | Result |
|---|---|
| Circle 70 and 50, heart 70, square 40 | two sites |
| Goat and jumpsuit, 50 to 90 mm | two sites |
| Circle 40, heart 40, jumpsuit 40 | none: the levers would touch the handle |
| Goat 40 | none: the places that fit are too close together |

All 12 library shapes at 65, 70, 85 and 110 mm got two sites. Placement took 2 to 20 ms. In a one-off check on 378 outlines (shapes and both artworks, several sizes and rotations), all 330 that got two sites gave closed shells for the grooves and the ears.

Run again: `python audit.py` and `python compile.py` in `packages/kernel/research/duolock` with CadQuery installed. `compile.py` never overwrites a released file.

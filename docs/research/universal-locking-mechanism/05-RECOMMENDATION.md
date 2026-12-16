# Recommended design

Deliverables 7 and 8. Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published.

## Recommendation

1. **Make the notch the standard interface** between stamp and lock.
2. **Make Click the lock,** three places per set, part of the cutter.
3. **Keep it optional and off by default.** No lock is a good answer for most sets.
4. **Keep the insert and the slide on paper.** Develop the insert only if springs break on the coupon, and the slide only if the click wears loose.
5. **Retire DuoLock for new sets** once Click passes its tests. Saved sets keep it.

None of this is a change yet. The owner decides after the coupon.

## Why

| Reason | Evidence |
|---|---|
| It fits the real load | 5 N to let go against 0.24 N of weight **[E]** |
| It removes the causes instead of adding room | 10 loose parts to 0; 8 tight running gaps to 0; grooves gone **[C]** |
| It forgives print error | next section |
| It works with the hand movement people already make | push down to stamp, pull up to park |
| It fits small and odd shapes | 84 of 84 outlines; at most 2.8 mm past the lip, except the gingerbread man at 40 and 50 mm: 4.7 **[C]** |
| Stamps of one outline can share a cutter | place depends on the outline only |
| It drops limits of the present lock | a mirrored set still closes, as notch and nub are symmetrical; the lock itself ends within the 4.00 mm lip, where the present pin reaches 5.25 **[C]** |
| It costs nothing when not used | a plain stamp also goes into a click cutter; the nubs then rub lightly |
| It is cheap to find out | 52 minutes, 19.5 g |

### What speaks against it

- **A click handle already lost a test here.** "It still comes off easily after repeated use" was the owner's verdict on the best of three. That joint had to resist the hand's pull and twist; this one holds 25 g. The lesson still counts: if the coupon wears loose, stop.
- **The nominal strain, 0.69 %, is just under an estimated limit of 0.79 %.** On a tight print it goes over. The limit itself is a guess from strength and stiffness, because no yield strain is published.
- **Root radii are smaller than the guides advise** (0.30 and 0.55 against 0.60).
- **A broken spring cannot be mended.**

## How much error it forgives

200,000 random prints **[C]**, each surface off by up to 0.10 mm **[A]**, stamp pushed anywhere in its gap, friction 0.35 **[A]**, three places at 120 degrees:

| Result | Value |
|---|---|
| Force to let go: lowest 1 %, middle, highest 1 % | 3.4, 5.1, 6.9 N |
| Sets with at least one nub that hardly catches (under 0.1 mm) | 6 % |
| Strain at the root, highest 1 % | 1.19 %: under the single-use limit, over the frequent-use one |

For comparison, the present lock has about a 20 % chance that all its gaps stay free under the same assumption.

## Dimensions and tolerances

All numbers are in [data/params.json](data/params.json), which the CAD reads. "Critical" sizes decide whether it works.

### The notch (standard interface, in the stamp)

| Size | mm | Tolerance | Critical |
|---|---:|---:|---|
| Depth | 0.70 | ±0.15 | no |
| Centre from the rear face | 1.45 | ±0.15 | no |
| Flat at the bottom | 0.30 | — | no |
| Flanks | 45° | — | no |
| Width | 4.40 | +0.5 / −0.3 | no |
| Solid in front of it | at least 0.60 | — | yes |
| Thinnest backing | 2.90 | — | yes |

An engraving on the working face does not count against the backing as long as it stays 3 mm from the notch **[A]**.

### The click (in the cutter)

| Size | mm | Tolerance | Critical |
|---|---:|---:|---|
| Nub reach past the bore | 0.90 | ±0.10 | **yes** |
| Overlap with the stamp's edge (reach − 0.35 gap) | 0.55 | ±0.20 | **yes** |
| Arm length, nub centre to root | 12.00 | ±0.3 | no |
| Arm thickness | 1.20 | ±0.08 | **yes**: force goes with its cube |
| Arm height | 3.00 | ±0.2 | no |
| Nub width, tip flat | 3.00, 0.30 | ±0.2 | no |
| Inner slot, outer slot | 0.60, 1.10 | −0.2 at most | no |
| Outer rim, end wall | 1.20, 1.20 | ±0.2 | no |
| Window in the wall | 4.20 × 3.40 high | ±0.2 | no |
| First-layer relief | 0.15, up to 0.20 high | — | yes |
| Solid behind the root | 2.00 | — | yes |
| Stamp's back below the rim at home | 0.20 | ±0.15 | no |
| Play at home, up and down | 0.15 each way | — | no |

Wall 2.00, gap 0.35, lip 4.00, height 17.00 and edge 0.50 stay as in R23.5. Only the window and the slots touch the cutter's body.

### By material and printer

| Choice | Value to start with | Status |
|---|---|---|
| PLA Tough+, A1 0.4 mm | reach 0.90 | to be set by the coupon |
| PLA Tough+, X2D 0.4 mm | reach 0.90 | to be checked after the A1 |
| PETG, any | reach 0.90, gap as the standard | **[A]**; softer and tougher, test only if PLA Tough+ breaks |
| PLA Basic | do not use for the cutter with Click | **[A]** |

The material changes **one number only, the reach**. Everything else stays the same.

### Where the springs go

- Three places, with the stamp's middle inside their triangle and pushes from all round. If only two fit, they must face each other within 30 degrees, at least half the size apart. Fewer than two: no lock, with a plain message.
- The edge may leave the nub's straight line by at most 0.25 over 3.8 mm.
- At least 3 mm of solid stamp behind a notch, and nothing thinner than 1.5 mm to the side.
- The module may lean up to ±18 degrees, stand up to 6 mm from the edge, and reach at most 5 mm past the lip.
- The handle and the artwork play no part in it.

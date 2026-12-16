# The thumb bolt

> **Printed and tested by the owner on 16 December 2026: it locks and unlocks, but is easily pulled out of the cutter by accident.** Replaced by the [captive thumb bolt](12-CAPTIVE_BOLT.md). The text below was written before that test.

> A sleeker version with everything under the rim is in [11](11-HIDDEN_BOLT.md). [Plate 5](TEST_SHEET_5.md) has both and replaces plate 4.

16 December 2026, after the owner's verdict on the flat bolt: once shut it is very hard to open with a fingernail, and dangerous so near the blade; and its nose reaches only about 1 mm into the opening, where at least 2 more are wanted. The owner accepts a rim 2 mm wider.

Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published. Nothing in this study is measured. Lengths are in mm. The standard's 4.00 rim is unchanged; 7.00 (the flat bolt's 5 plus 2) is a proposal for cutters with this lock only.

![Open, shut, from the blade side, and from inside](figures/thumb-3d.png)

## What changed

| Remark | Answer |
|---|---|
| Needs a fingernail | A button 12 wide and 5.1 deep that stands 3 above the rim. You push its side with the pad of the thumb, like the switch on a torch |
| Dangerous | The button is on the **hand's side** of the rim. The blade points the other way, and to open the bolt the thumb moves away from the opening. The flat bolt had its tab on the blade side |
| Nose too short | It reaches **3.0** past the cutter's wall instead of 0.9, and 2.65 into the stamp instead of 0.55 **[C]** |
| Rim may be wider | 7 instead of 5. All of it is used: button 5.1, travel 3.4 |

Both old bolts, with the gap and solid, share the same fault, so this one replaces both.

## How it works

![Sections: in use, and stored](figures/thumb-section.png)
![The bolt from all sides](figures/thumb-all-sides.png)

One piece, shaped like an H lying down: the button, a neck through a slot in the rim, and a block with two thin wings on the blade side. The rim between button and wings holds the bolt. The wings are the spring: a small ridge under each tip clicks into one of two grooves, open and shut. The slot under the button is where the rim goes; there is no other gap.

- **It holds by shape.** The old nose had sloping sides and gave way at about 4 N **[E]**. This one is square and runs through a window in the cutter's wall. One bolt should carry about 10 N with half the strength in reserve **[E]**. Stamp and handle weigh about 0.25 N **[C]**.
- **It should not come out when you open it.** The open groove has a steeper outer side: past it takes about 6 N, against 2.4 N for the normal click **[E]**.
- **The nose finds its notch.** Its tip is bevelled and catches a stamp that sits up to 0.8 too high or too low **[C]**.

| Property | Value |
|---|---|
| Push to slide one bolt | 2.4 N; 1.3 to 3.5 with 0.1 of print error in the click **[E]** |
| Bending in the wings | 0.72 %, up to 1.05 % **[E]**. Estimated limit for frequent use 0.79 % |
| Plastic | 0.33 g a bolt **[C]** |
| Open bolt behind the rim's edge | 0.20 **[C]** |

## Where it fits

Three places on **82 of 84** outlines, with one bolt size for all **[C]**. The star and the goat of 40 have none. The deep nose no longer needs a nearly straight edge, so a longer second bolt is not needed.

Past a 7 mm rim, worst corner: half of the outlines 0.7 or less, at most 2.0 **[C]**. Between the button and the glued handle there are at least 10 mm for the thumb, except on the jumpsuit (6.2) and the heart (7.9) of 40 **[C]**. Its place depends on the outline only, so stamps of one outline can share a cutter.

![Goat 75, open and shut](figures/bolts-goat75-thumb.png)

## How it prints

The bolt stands on its outer face, nose up, 8.4 high. Looked at in the sliced toolpaths, not on a printer:

- No supports. The only overhangs are the bevels and the click ridges, half a millimetre high.
- The wings are two full lines and bend along the layers. The nose is solid, but it is loaded across the layers, where plastic is weaker. The 10 N above takes that into account.
- In the cutter, the window needs a bridge of 4.6; in the stamp, the notch needs one of 5. Both are short.
- **The click depends on the layer height.** The rim under the wings is 1.16 thick, seven layers at 0.16. At another layer height this number must change with it.

## What was checked

On the test ring and on whole cutters, circle 75, goat 75 and circle 40 ([data/bolts-thumb.json](data/bolts-thumb.json)) **[C]**:

- With the bolts open nothing stands in the opening: 0 mm³.
- The stamp passes in 45 places without touching.
- Shut and open, no part overlaps another. On the way between, only the click ridges touch.
- Every cutter and stamp is one valid solid.

The check is rigid: it does not bend the wings, and no hand was in it.

## Against it

- **The hand's side is no longer smooth.** Three buttons stand 3 above the rim where you press. Tests 4 and 5 on the plate ask whether that annoys; a lower button of 2 is on the plate too.
- **An accidental push is still possible.** Squeezing meets the rim's edge first, and pressing down does not slide the bolt, but a palm that slides inward could. Test 4 decides.
- **A forgotten shut bolt no longer gives way.** The old nose was pushed back by the stamp. This one stops it, and a hard push could break the nose or chip the stamp. The raised button, in another colour, shows which way it stands. Never force the stamp.
- **The cutter is 4 wider overall** than with the 5 mm rim.
- **The stamp loses more edge:** three notches 5 wide and 3 deep. Above and below each, 0.95 and 0.90 of the 4 mm back remain **[C]**.
- **The slot goes through the rim,** so flour can get in. The bolt comes out for washing. It is a small loose part then, not for small children.

## Test plate 4

![Ring, disc and bolts](figures/coupon4.png)

A ring with four equal places, a disc and five bolts: light, normal (two), firm, and one with a low button. Sliced for the A1 in PLA Tough+: **41 minutes, 15.1 g, no warnings** ([data/coupon4-slice.json](data/coupon4-slice.json)). Not printed. Steps: [test sheet 4](TEST_SHEET_4.md).

## Dimensions

All in [data/params.json](data/params.json) under `thumb`. Drawn by `cad/thumb.py`; `cad/bolts.py`, `scripts/place.ts` and `scripts/slice-coupon.ts` take the word `thumb`; pictures by `cad/thumb_figure.py`.

| Size | mm | Critical |
|---|---:|---|
| Rim | 7.00 | no |
| Button: width, depth, height | 12.0, 5.1, 3.0 | no |
| Nose: past the wall, width, thickness | 3.0, 4.0, 1.6 | no |
| Travel | 3.40 | no |
| Wings: full width, thickness | 17.2, 0.70 | thickness **yes** |
| Rim between button and wings, and play | 1.16, 0.25 | **yes** |
| Click ridge, groove depth | 0.47, 0.48 | **yes** |
| Neck, room each side | 3.2, 0.25 | no |
| Notch in the stamp: width, depth, height | 5.0, 3.0, 2.15 | no |

For Charm Studio it would mean the same work as listed in [09](09-FLAT_BOLT.md#what-it-would-mean-for-charm-studio), with a 7 mm rim. That needs the owner's approval and a standard revision, and only after plate 4 has passed.

# The hidden bolt

> **Printed and tested by the owner on 16 December 2026: nearly impossible to unlock, and it can come off. Dropped.** Why: [12](12-CAPTIVE_BOLT.md#what-plate-5-showed). The text below was written before that test.

16 December 2026. The owner asked for a second version next to the [thumb bolt](10-THUMB_BOLT.md), with the bolt underneath as in the first flat bolt because that looks sleeker, and for one test plate with both.

Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published. Nothing is measured. Lengths are in mm. The 7 mm rim is a proposal for cutters with this lock only; the standard's 4.00 is unchanged.

![Both designs, shut](figures/bolt-two-designs.png)

## How it works

![Shut, open, and going in](figures/under-3d.png)
![Sections: in use, and stored](figures/under-section.png)
![The bolt from all sides](figures/under-all-sides.png)

The whole bolt lies under the rim, on the blade side. The hand's side is smooth: no slot, no button. A fin, 5 wide, 4.05 deep and 5.5 high above the rim, stands on it. To open, pinch the fin between thumb and finger and pull outward; to shut, push it in. Grooves on both sides of the fin stop the fingers from slipping.

Two wings are the spring, held under leaning sides of the channel as in the flat bolt. Near the nose, two shoulders slide under leaning sides of their own when the bolt is shut. They are there so that a falling stamp loads them and not the thin wings.

Nose reach and stamp notch are the same as for the thumb bolt, so one stamp fits both.

## The two side by side

| | Thumb bolt | Hidden bolt |
|---|---|---|
| Hand's side | three buttons, 3 high | smooth |
| You open it by | pushing with the thumb | pinching and pulling |
| Where the fingers are | side away from the blade | **blade side**, outside the blade |
| Cutting edge | on the other side of the cutter | 9 higher than the top of the fin **[C]** |
| Nose reach | 3.0 | 3.0 |
| Push to slide one **[E]** | 2.4 N (1.3 to 3.5) | 2.5 N (1.2 to 3.8) |
| Bending in the wings **[E]** | 0.72 % (to 1.05) | 0.70 % (to 1.06) |
| One bolt may carry **[E]** | about 10 N | about 9 N |
| Outlines with three places, of 84 **[C]** | 82 | 82 |
| Past a 7 mm rim: straight edge, middle, worst **[C]** | 0, 0.7, 2.0 | 1.25, 2.1, 3.6 |
| Room left for dough under it **[C]** | all 13 | 9 |
| Washing | slot through the rim | channel closed on the hand's side |

Both miss the star and the goat of 40.

**Judgement:** the hidden bolt looks better from above. The thumb bolt is safer by its layout, since the fingers never go to the blade side. The hidden one answers the safety remark only in part: the fin is thick enough to pinch, it stands well below the cutting edge, and the pull goes away from the blade, but the fingertips come close to the blade's outer wall when the bolt is shut. Only a hand can tell whether that is good enough.

## Against the hidden bolt

- **Fingers on the blade side.** See above. Test 2 on the plate asks this first.
- **It sticks out more.** The fin must be deep enough to pinch and still clear the opening, so the housing ends 1.25 past the 7 mm rim on straight edges and up to 3.6 on curves.
- **An accidental push.** Open, the fin ends 0.20 behind the housing's edge **[C]**, but fingers curled under the rim could push it.
- **Thick dough.** The fin reaches down to 9 above the table. Thicker dough right beside the cutter would touch it.
- **A forgotten shut bolt stops the stamp**, as with the thumb bolt, and it is harder to see from above. Never force the stamp.
- **The click depends on a tenth,** and on 0.16 layers, as with the thumb bolt.

## How it prints

Standing on its outer face, nose up, 9.7 high. In the sliced toolpaths: no supports, wings of two full lines, fin and nose solid. The shoulders grow out of the fin at 45 degrees. Not looked at on a printer.

## What was checked

On the shared test ring and on circle 75, goat 75 and circle 40 ([data/bolts-under.json](data/bolts-under.json), [data/coupon5.json](data/coupon5.json), [data/under-moves.json](data/under-moves.json)) **[C]**:

- With the bolts open nothing stands in the opening: 0 mm³, and the stamp passes in 45 places without touching.
- Shut and open, no part overlaps another.
- Lifted by its click, the stiff part of the bolt still clears the cutter and the notch. It also goes in from outside without touching, its click aside.

The checks are rigid and no hand was in them.

## Test plate 5

![One ring, both designs](figures/coupon5.png)

One ring with a blade of the real height, two places for each design, one disc, and four bolts of each: light, two normal, firm. Sliced for the A1 in PLA Tough+: **52 minutes, 17.5 g, no warnings** ([data/coupon5-slice.json](data/coupon5-slice.json)). Not printed. It replaces plates 2, 3 and 4; the low thumb button of plate 4 is left out. Steps: [test sheet 5](TEST_SHEET_5.md).

Dimensions are in [data/params.json](data/params.json) under `under`, on top of those under `thumb`. Drawn by `cad/under.py` and `cad/under_figure.py`; `cad/bolts.py` and `scripts/slice-coupon.ts` take `both`, `cad/bolts.py` and `scripts/place.ts` take `under`.

# The captive thumb bolt

16 December 2026. Drawn after the owner's test of [plate 5](TEST_SHEET_5.md), the first printed result of this study.

Marks: **[C]** calculated, **[E]** estimated, **[T]** the owner's hands-on finding, no instrument. Lengths are in mm. The 7 mm rim is a proposal for cutters with this lock only; the standard's 4.00 is unchanged.

## What plate 5 showed

Printed on the X2D in PLA Tough+.

| Bolt | Finding **[T]** | Cause |
|---|---|---|
| [Thumb bolt](10-THUMB_BOLT.md) | Locks and unlocks, but is easily pulled out of the cutter by accident: barely anything stops it | Its channel was open at the outside. Only the steeper side of the last groove held it, estimated at 6 N. That is a click, not a stop |
| [Hidden bolt](11-HIDDEN_BOLT.md) | Nearly impossible to unlock; the thin spring also lets it come off | Most likely the fin is pulled well away from the line the bolt slides on, so the bolt tilts and jams. The thin wings were also what kept it in the cutter |

**The hidden bolt is dropped.** A lower fin would jam less but be harder to hold, so a small change would not cure it. The thumb bolt's action works and is kept.

The lesson for every later version: **a spring may make the click, but must never be what keeps a part in place.**

## The new design

![Shut, open, and how it goes together](figures/slider-3d.png)
![Sections: open and shut](figures/slider-section.png)

Same button, same thumb movement, same nose, same notch in the stamp. Two things differ:

- **The slot is closed at both ends.** A post, 4.6 by 2.2 thick, joins the button to the slider and runs in a slot inside the rim. Fully open, it stands against solid plastic. In the drawing it cannot pass either end in any attitude its play allows **[C]**. The post should take about 34 N, against 2.3 N for the click **[E]**.
- **The bolt is two parts, glued once.** Otherwise it could not get into a closed slot. The slider goes in from the blade side, nose first; the button goes in from the hand's side. The stop does not rely on the glue, but the button staying on does.

The wings now only make the click. They lie inside a closed pocket and carry nothing else.

| Property | Value |
|---|---|
| Push to slide, normal and firm | 2.3 N, 4.2 N **[E]** |
| Bending in the wings, normal and firm | 0.75 %, 1.36 % **[E]**. Estimated limit for frequent use 0.79 %, so the firm one is for comparing the feel only |
| Fits | 81 of 84 outlines; not the star of 40 and 50, nor the goat of 40 **[C]** |

## What was checked

On the test ring and on circle 75, goat 75 and circle 40 ([data/bolts-slider.json](data/bolts-slider.json)) **[C]**: open, 0 mm³ in the opening; the stamp passes without touching; no overlap shut, open or on the way, except the click ridges. All parts are valid single solids. The slider can be laid into its pocket by tilting it up to 28 degrees ([data/slider-moves.json](data/slider-moves.json)).

The toolpaths of one slider and one button were looked at: no supports. A first version had a glue hole that nearly cut the nose off its block; the hole was made smaller.

## Against it

- **It cannot be taken out for washing.** Flour can get into the slot and the pocket, which is open on the blade side for rinsing.
- **Glue in the wrong place locks the bolt for good.**
- **Two small parts per bolt, and one gluing step.**
- **The housing sticks out further past the 7 mm rim** than the thumb bolt's, because the slot now has an outer wall: half of the outlines 1.5 or less, at most 3.4, against 0.7 and 2.0 **[C]**.
- As before: three buttons on the side you press on, and a bolt left shut stops the stamp instead of giving way.

## Test plate 6

![Ring, disc and bolts](figures/coupon6.png)

X2D, 0.4 mm, PLA Tough+: **41 minutes, 15.8 g, no warnings** ([data/coupon6-slice-x2d.json](data/coupon6-slice-x2d.json)). Not printed. Steps: [test sheet 6](TEST_SHEET_6.md).

Dimensions are in [data/params.json](data/params.json) under `slider`, on top of `thumb`. Drawn by `cad/slider.py`; checks in `cad/slider_check.py`; pictures by `cad/slider_figure.py`; `cad/bolts.py`, `scripts/place.ts` and `scripts/slice-coupon.ts` take the word `slider`.

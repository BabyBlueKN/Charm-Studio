# The captive thumb bolt

> **Version 2 was printed and tried too (plate 7): loose even after gluing, tedious to glue, and it barely catches when shut.** Its successor, the [snap-in bolt](13-SNAP_BOLT.md), failed. The text below was written before that test.

> **Version 1 was printed and tried by the owner on 16 December 2026 (plate 6). Wishes: a button 2 thick, a stronger hold, and bigger, dimple-shaped places to click into. Version 2, below, answers them; [plate 7](TEST_SHEET_7.md) tests it.** The parts after "Version 2" were written for version 1; where they differ, version 2 counts.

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

## Version 2, after plate 6

The owner's findings **[T]**: the button could be 2 thick. The spring should hold more strongly, with arms twice as thick or bumps taller and bigger. The four small grooves per bolt need high precision before the click falls into place; bigger, dimple-like ones should glide better.

![Sections, and one bump in its hollow](figures/slider-section.png)

| | Version 1, plate 6 | Version 2, plate 7 |
|---|---|---|
| Button height | 3.4 or 2.44 | **1.96**, three grip grooves |
| Arms, thick | 0.68 (firm 0.84) | **A 1.00, B 1.16, C 1.32** (C is twice as thick) |
| Arms, wide at root and tip | 2.5, 1.4 | 3.0, 2.0 |
| Bump | ridge 0.3 wide at the tip, 0.8 long | 0.7 flat with rounded edges, 2.0 at the foot, 1.2 long |
| Place to click into | four narrow grooves | **two wide hollows on each side, with one low hill between them** |
| Slopes | 45 degrees, in layers of 0.16 | 40 degrees, in layers of 0.08 |
| Push to leave either end | 2.6 N, firm 4.8 N **[E]** | A 5.7 N, B 8.9 N, C 13 N **[E]** |
| Push while gliding | 0.7 N **[E]** | A 2.6 N, B 4.0 N, C 5.9 N **[E]** |
| Bending in the arms | 0.69 %, firm 0.85 % **[E]** | A 0.97 %, B 1.13 %, C 1.29 % **[E]** |

Pushes are higher than first written for version 1 (2.2 and 4.1 N), because they now count the friction of the button on the rim as well.

**Why it needs less precision.** The hollows run on past both ends of the travel. So the bump has no exact place to find: over the hill, it drops. Where the bolt stops is set by the post alone.

**Thicker arms, not a deeper bend.** A taller bump would bend the arms more and tire them sooner. The bump is therefore wider and longer, but bends the arms by the same 0.2.

**The price of a strong hold.** All three bend more than the estimated limit for frequent use, 0.79 %; C comes close to the one for single use, 1.31 %. So C may hold best when new and tire first. Even a worn-out click cannot let the bolt out. The estimates are rough for arms this short, so the thumb and 500 strokes decide.

The slot, post, nose, stamp notch, width and bump on the rim are unchanged, and so are the 82 of 84 outlines **[C]**. The same checks were run again: 0 in the opening, no overlap, not past either stop, slot always hidden **[C]**. Plate 7: **48 minutes, 16.3 g, no warnings** ([data/coupon7-slice-x2d.json](data/coupon7-slice-x2d.json)). Toolpaths of the hollows, sliders A and B and a button were looked at: no supports. A first drawing had round bumps; the hold faded before the top of the hill, and the tips would have printed as thin towers, so it was changed.

## The design

![Shut, open, and how it goes together](figures/slider-3d.png)

The thumb movement, the nose and the notch in the stamp are as before. What differs:

- **The slot is closed at both ends.** A post, 4.2 by 2.2 thick, joins the button to the slider and runs in a slot inside the rim. Fully open, it stands against solid plastic. In the drawing it cannot pass either end in any attitude its play allows **[C]**. The post should take about 29 N, against 2.2 N for the click **[E]**.
- **The bolt is two parts, glued once.** Otherwise it could not get into a closed slot. The slider goes in from the blade side, nose first; the button goes in from the hand's side. The stop does not rely on the glue, but the button staying on does.

The arms now only make the click. They lie inside a closed pocket and carry nothing else.

## Three wishes of the owner, same day

1. **The button hides the slot,** open, shut and half way: nothing of it is left uncovered, seen from straight above **[C]**. For that the button must be as long as the post plus twice the travel, so it is 9.45 long in the direction it slides. Its ends slope, so the grip on top stays 5.45 long.
2. **It must last.** At rest, open or shut, the arms are not bent at all; they bend 0.2 only during the click. They are wide at the root and narrow at the tip, which spreads the bending. A firmer click comes from thicker arms, not from a deeper bend.
3. **Narrower, above and below.** Button 9 wide (12 before), slider 17.0 (18.3 before), housing 19.6 (20.9 before). Longer arms would last better still, but would make it wider again; this is the middle way.

| Property | Value |
|---|---|
| Push to slide, normal and firm | 2.2 N, 4.1 N **[E]** |
| Bending in the arms, normal and firm | 0.69 %, 0.85 % **[E]** (0.72 % in plate 5's bolt). Estimated limit for frequent use 0.79 %, so the firm one may tire sooner |
| Fits | 82 of 84 outlines; not the star and goat of 40 **[C]** |

**Nobody knows yet how long it lasts.** These are estimates. Test sheet 6 asks for 500 strokes. If the click wears out, the bolt gets loose but still cannot come out.

## What was checked

On the test ring and on circle 75, goat 75 and circle 40 ([data/bolts-slider.json](data/bolts-slider.json)) **[C]**: open, 0 mm³ in the opening; the stamp passes without touching; no overlap shut, open or on the way, except the click ridges. All parts are valid single solids. The slider can be laid into its pocket by tilting it up to 28 degrees ([data/slider-moves.json](data/slider-moves.json)).

The toolpaths of one slider and one button were looked at: no supports. A first version had a glue hole that nearly cut the nose off its block; the hole was made smaller.

## Against it

- **It cannot be taken out for washing.** Flour can get into the slot and the pocket, which is open on the blade side for rinsing.
- **Glue in the wrong place locks the bolt for good.**
- **Two small parts per bolt, and one gluing step.**
- **The housing sticks out further past the 7 mm rim,** in a rounded bump: half of the outlines 3.6 or less, at most 4.9, against 0.7 and 2.0 for the thumb bolt **[C]**. That is the price of hiding the slot: the open button must stay behind the edge (by 0.2), or a squeeze on the rim could shut it. Without the cover it would be about 2 less.
- **Shut, the button reaches 0.85 over the stamp's edge.** It does not touch it.
- As before: three buttons on the side you press on, and a bolt left shut stops the stamp instead of giving way.

## Test plate 6 (version 1)

![Ring, disc and bolts](figures/coupon6.png)

X2D, 0.4 mm, PLA Tough+: **42 minutes, 16.5 g, no warnings** ([data/coupon6-slice-x2d.json](data/coupon6-slice-x2d.json)). Printed. Steps and findings: [test sheet 6](TEST_SHEET_6.md).

Dimensions of version 2 are in [data/params.json](data/params.json) under `slider`, on top of `thumb`. Drawn by `cad/slider.py`; checks in `cad/slider_check.py`; pictures by `cad/slider_figure.py`; `cad/bolts.py`, `scripts/place.ts` and `scripts/slice-coupon.ts` take the word `slider`.

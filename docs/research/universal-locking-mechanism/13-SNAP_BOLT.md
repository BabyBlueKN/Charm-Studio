# The snap-in thumb bolt (version 3)

> **Printed and tried by the owner on 16 December 2026: failed, worse than version 2. Dropped.** It worked once, and only towards shut. When opened it binds, and the button comes off **[T]**.
>
> **Why it binds: a design fault.** The free ends of the L-shaped legs point outward. When the bolt is opened, the hill pushes back on those ends and turns the legs outward, harder into the hill. When it is shut, the same push turns them away. With friction, the leg jams as soon as the push along the slide is more than about 1.9 times the sideways push; at the start of opening it is about 4 times **[E]** ([data/snap-jam.json](data/snap-jam.json), `cad/snap_jam.py`). The forces further down left this out and are wrong.
>
> **Why the button comes off [E]:** only two hooks at the open ends of the tines pull the slider outward. A hard pull on a jammed slider spreads them, and that lets go of the button's head.
>
> **Lessons:** work out a spring in both directions, with the push along the slide included. Never let the part that carries the pull also be the part that has to spring open. Try one lock on a small piece of rim before a whole ring.
>
> The text below was written before that test.

16 December 2026. Drawn after the owner's test of [plate 7](TEST_SHEET_7.md). It replaces the glued [captive bolt](12-CAPTIVE_BOLT.md).

Marks: **[C]** calculated, **[E]** estimated, **[T]** the owner's finding by hand or on video. Lengths are in mm. The 7 mm rim is a proposal for cutters with this lock only.

## What plate 7 showed

The owner's findings **[T]**:

- The thin button is good. **Kept.**
- The bolt is fairly loose, even after gluing.
- Gluing is tedious and slow.
- It drops into place reliably only when open. Shut, the hollows barely catch it.

The owner's video, from the blade side, shows the bolt twisting in its pocket as it slides, and at times coming to rest short of shut.

Likely causes **[E]**:

- **The click worked up and down and bit only 0.2 deep.** A button glued a tenth too high takes half of that away. Stronger springs could not cure it.
- **Nothing guided the ends of the arms,** so the bolt could twist.
- The bolt had 0.28 of play up and down.

Why shut was worse than open is not explained for certain: the two ends were drawn alike.

## What is new

![Seen from the blade side, shut and open, and cut across the button](figures/snap-section.png)
![The parts and how they go together](figures/snap-3d.png)

- **The click works sideways.** Two long L-shaped legs carry a round bump each. It rides over a hill in the side wall of the pocket, 0.5 high instead of 0.2. Its height no longer matters, and the nozzle draws its curve directly, so there are no layer steps to slide over.
- **It pulls itself to the end.** At both ends the bump still leans on the hill's round corner and presses the bolt against its stop. That should take away the rattle in the sliding direction.
- **It runs between rails.** The legs slide 0.1 beside straight walls, so the bolt can hardly twist.
- **No glue.** The button is pressed in once. Its head spreads two tines in the slider by 0.3 and they close under it.
- **Less play up and down:** 0.12 instead of 0.28.

Unchanged: the button's size and 2 mm height, the hidden slot, the post that stops against solid plastic, the 3 mm nose and the notch in the stamp.

| Property | Leg A, 0.90 | Leg B, 1.05 |
|---|---|---|
| Push to leave either end | 4.1 N **[E]** | 6.9 N **[E]** |
| Push while gliding | 1.5 N **[E]** | 2.5 N **[E]** |
| Bending, on top of the hill | 1.1 % **[E]** | 1.3 % **[E]** |

The click is now about 2.7 times the gliding push (2.2 times on plate 7), so it should feel clearer.

## What was checked

On the test ring, circle 75, goat 75 and circle 40 ([data/bolts-snap.json](data/bolts-snap.json), [data/snap-moves.json](data/snap-moves.json)) **[C]**: open, 0 in the opening; the stamp passes without touching; the bolt touches the cutter nowhere but at its bumps, where 0.026 mm³ each is the lean meant to be there. It cannot pass either stop. The slot is hidden open, half way and shut. The slider can be laid in by tilting it up to 28 degrees. Three places on 82 of 84 outlines, as before (not the star and goat of 40).

Toolpaths of the pocket, both sliders and both buttons were looked at: no supports.

## Against it

- **Not printed yet.** The snap, the click and the fit are drawn and estimated only.
- **The button is meant to stay for good.** It may come off if pried hard, and the bolt still cannot be taken out for washing. The pocket is open to the blade side for rinsing.
- **Pressing it in bends the tines by about 1.8 % [E],** more than the estimated limit of 1.31 % for a single use. They might whiten or stay slightly open.
- **The legs bend more than the estimate for frequent use,** 0.79 %. Wear is for the 500 strokes to show. A worn click cannot let the bolt out.
- **The housing is squarer at its outer corners,** and 0.6 thicker than the rim on the blade side. It is 17.7 wide, 19.6 before. Past the 7 mm rim it stands out 3.3 in the middle of the outlines and at most 4.3, against 3.6 and 4.9 before **[C]**.
- As before: the rim bump, three buttons on the side you press on, and a bolt left shut stops the stamp.

## Test plate 8

![Ring, disc and bolts](figures/coupon8.png)

X2D, 0.4 mm, PLA Tough+: **46 minutes, 16.5 g, no warnings** ([data/coupon8-slice-x2d.json](data/coupon8-slice-x2d.json)). Not printed. Steps: [test sheet 8](TEST_SHEET_8.md).

Dimensions are in [data/params.json](data/params.json) under `snap`, on top of `slider` and `thumb`. Drawn by `cad/snap.py`; pictures by `cad/snap_figure.py`; `cad/slider_check.py`, `cad/bolts.py`, `scripts/place.ts` and `scripts/slice-coupon.ts` take the word `snap`.

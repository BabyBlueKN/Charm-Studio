# The sideways slide, redrawn after the trial

17 December 2026. The owner tried plate 13, the [sideways slide](18-SIDEWAYS_SLIDE.md). This is the next version. It is used in the same way: slide the button one way and the bolt comes out, the other way and it goes back. It is still two parts.

Marks: **[T]** tried by hand by the owner, **[C]** calculated, **[E]** estimated, **[A]** assumed. Lengths in mm.

**Printed on the A1 in plain PLA and tried by the owner on 17 December: not passed [T].** The rib glided better than the pin and moved the bolt more exactly. But the feet barely caught under ledges that were too shallow, so the buttons fell through with the cutter turned over. The leaf barely sprang, the bolt moved by itself, and the wall behind the recess was far too thin. The next version keeps the rib: [the wedge slide](21-WEDGE_SLIDE.md).

![The parts](figures/strong.png)

## What the trial showed **[T]**

1. **The button binds both ways.** It takes two hands: one pushes the button, the other straightens the bolt. With a stamp in place that cannot be done.
2. **The bolt is flimsy,** most of all at its open end.

## Why it bound **[C]**

Two faults add up. `cad/bind.py` works them out.

- **The slot was too steep.** The bolt moves 1.4 for every 1 of the button. The pin then pushes the bolt more sideways, against its channel, than forwards.
- **The pin pushed beside the middle.** That twists the bolt until its corners stand against the channel. This is what the owner straightened by hand.

| Friction between the parts **[A]** | Plate 13, out | Plate 13, back | Now, both ways |
|---|---|---|---|
| 0.15, very smooth | 8.6 | 3.4 | 1.1 |
| 0.20 | **binds** | 5.0 | 1.4 |
| 0.30 | **binds** | 27 | 2.1 |
| 0.35, our usual guess for printed PLA | **binds** | **binds** | 2.7 |
| 0.45, rough | **binds** | **binds** | 5.4 |

The numbers are the push on the button for each newton that holds the bolt back, at best. "Binds" means that no push moves it. The version drawn on the morning of the same day had the same slot and would very likely have bound as well.

**This is a calculation, not a proof.** It counts every way the parts can touch. In the new version there is always an easy way to move. There are also unlucky ways, with the bolt twisted between rib and channel, that need far more. Only a print can tell.

## What changed

| | Plate 13 | Now |
|---|---|---|
| **Drive** | a thin pin on the button, in a slot through the bolt | **a slanted rib under the button, in a groove across the bolt.** It pushes near the bolt's middle |
| Bolt travel for 1 of the button **[C]** | 1.4 | 0.6 |
| **Bolt** | two thin arms, open at one end, 1.56 thick | **a solid bar, 2.06 thick,** 1.25 under the groove |
| Button's drive starts to give, bolt blocked **[E]** | about 7 N | about 22 N |
| **Ends of the way** | a catch on the spring at one end | a solid wall at both ends, about 97 N **[E]** |

The bolt's nose keeps its thickness of 1.56, because it has to fit the notch in the stamps that are already printed. Behind the cutter's wall the bolt is thicker.

## How the button goes in and stays in

![How it snaps in](figures/strong-snap.png)

The owner set the rules for this:

- The button goes in once and is not meant to come out.
- The ledges of the housing run through without gaps and are square. So are the button's feet, where they hold.
- The button's feet have one chamfer, at the bottom edge that faces outwards.
- One of the three housings on the test ring has a matching chamfer on top of its outer ledge. The other two have none.
- The button has a relief cut along its middle. A solid button was drawn too and dropped: it would hardly go in.

The cut leaves a strip on the outer side that bends aside on the way in, about 2.2 % once **[C]**. It also makes the click. Pressing in takes about 5 N **[E]**; pulling out about 16 N **[E]** before the strip starts to give. The foot on the blade's side is stiff and runs the whole length. The foot on the outer side is on the strip only, and gets deeper towards its tip.

**What is left as a weak point:** if the strip broke off, the button could come out. Then it can be cut out and a new one pressed in.

## A second version with a round pin

The owner asked for both: one with the thin rib, one without it. In the second version a round pin, 2.2 thick, runs in the same slanted groove. Ledges, cut, spring, click and travel are the same, so the plate compares only the drive.

![Rib and pin](figures/strong-rib-pin.png)

| | Rib | Pin |
|---|---|---|
| Touches the bolt | along a line, which helps to keep it straight | at one place, which can still twist it |
| Push for each newton at the bolt, friction 0.20, at best **[C]** | 1.4 | 1.9 |
| The same, friction 0.35 | 2.7 | 14.6 |
| The same, friction 0.40 and 0.45 | 3.6 and 5.4 | **binds** going out |
| Room to the housing's walls and ledges, in place and going in **[C]** | 0.26 or more | 0.27 or more |
| Drive starts to give, bolt blocked **[E]** | about 22 N | about 65 N |
| Bolt's wall behind the groove gives, unlocking **[E]** | about 10 N | about 9 N |
| Bolt, width behind the wall **[C]** | 4.0 | 6.2 |
| Window in the cutter's wall **[C]** | 4.3 wide | 6.5 wide |
| Beyond a 5 mm rim, straight edge and most curved **[C]** | 2.5 and 4.4 | 3.4 and 5.7 |
| Three fit, of 84 outlines **[C]** | 82 | 82 |

**What we expect:** the rib slides more easily, the pin is stronger. The pin stands only 1.15 out of the button and has a wider foot. It was drawn 1.8 thick first, at about 23 N; the owner doubted that it would last, so it was made thicker. Wear is not known for either.

## Room round the moving parts

The owner saw in the picture that the rib ran right up to the edge of the button's foot. It did: in place it was 0.1 from the housing's wall, and on the way in it passed the ledge with 0.01 to spare. The overlap check could not see that, because the parts did not touch. Now:

- **The rib** stops 0.25 short of the button's sides and its end, so it is at least 0.26 from wall and ledge, in place and on the way in **[C]**. That shortens it a little: it started to give at about 15 N instead of 20 **[E]**; with the shallower groove below it is about 22 N. The check of this room is now part of `strong_check.py`, for the pin too.
- **Where the bolt goes when it is drawn back.** Behind the button the bolt's back end goes into a recess; without it the bolt would reach 1.3 less into the stamp. It now has 0.25 room each side, 0.35 above and 0.3 behind (was 0.15, 0.14 and 0.12). Its opening is a wide funnel, 1.5 each side, and its roof slopes, so it prints without a flat bridge that could sag. The bolt's back end is bevelled.
- **What keeps the bolt in line,** the owner asked. The lower part of the bolt runs in a track with 0.15 room each side, from the window in the cutter's wall right to the end, under the recess too. So 5.5 of the bolt's length is guided when shut and all of it, 8.5, when open; with the lock open it was 4 before, about as long as the bolt is wide, where a slider starts to tip. The bolt turned 1 degree is free, at 2 degrees it touches **[C]**.

![The track](figures/strong-track.png)

## Printing the bolt

The owner warned that a complicated bolt would not print as drawn. It lies flat, groove up, so the groove, the bevels and the step at the nose all open upwards: no supports and no bridges. The toolpaths show it as a solid floor with two walled pieces on it.

What was weak: the wall behind the groove was 0.6 thick, about one line, and when unlocking the rib pushes it across the layers. It would have started to give at about 5 N **[E]**. Now the groove is 0.8 deep instead of 1.1 and that wall is 0.9 thick (1.0 on the pin's bolt): about 10 N **[E]**. The floor under the groove is 1.25 thick, and the track is taller. It costs 0.3 more beyond the rim.

![The wall behind the groove, before and now](figures/strong-wall.png)

![Room round rib, pin and bolt](figures/strong-room.png)

## What it costs

This is the version with the rib.

| | Plate 13 | Now |
|---|---|---|
| Button's way **[C]** | 2.9 | 5.2 |
| Button, length and width seen **[C]** | 8.0 × 3.55 | 8.8 × 3.9 |
| Whole lock, along the rim **[C]** | 14.0 | 16.5 |
| Beyond a 5 mm rim, straight edge **[C]** | 1.05 | 2.5 |
| The same, on the most curved edge **[C]** | 3.0 | 4.4 |
| Housing, height **[C]** | 5.4 | 5.9 |
| Push to slide over the click, normal spring **[C]** | 3.9 N | 3.9 N |
| Three fit, of 84 outlines **[C]** | 83 | 82 |
| Old stamp discs fit | yes | yes |

A gentle slant needs a longer way. That is where the extra length comes from. The two cutters where three do not fit are the 40 mm star (none) and the 40 mm goat (two).

**The bolt could be pushed back, in theory.** On plate 13 the slot ran straight at the end, so the bolt could not move the button. A straight groove cannot do that. Friction holds it from about 0.3 up, whatever the push; below that the click holds about 25 N at friction 0.2 **[C]**. Pushing and pulling on the stamp does not push the bolt back, because that force goes across it.

## Checked in the CAD **[C]**

- Straight edge, 45 mm test ring, circle 40, heart 50, goat 75 (the pin only on the first two): all parts are single valid solids. Nothing overlaps on the way in or while sliding, except where the spring is meant to press.
- 0 in the opening when open. The stamp is held both ways. Shut, the bolt reaches 2.65 into it, as before.
- Test plate 15, sliced for the X2D in PLA Tough+: success, no warnings, 54 minutes, 17.0 g. The toolpaths were looked at.

## Not known

- Whether it really slides with one hand, and which of the two does it better. That is the first thing to try.
- How cleanly the square ledges print. They hang over by about one line of plastic, with nothing below.
- Whether the matching chamfer helps. That is why only one housing has it.
- How it wears, and how much flour the pocket collects. The button does not come out for washing.

![The rings](figures/coupon15.png)

![Three cutters](figures/strong-sets.png)

# The slide with a snap-in cover

17 December 2026, the owner's idea after plate 15: instead of a button that springs into the cutter's housing, the housing's upper half is a separate cover that snaps in. The button becomes one solid piece with wide lips, the cover is its rail, and a new click holds the bolt open or shut. The slanted rib from plate 15 stays. Three parts: bolt, button, cover. The wedge slide of [plate 16](21-WEDGE_SLIDE.md) is not printed; this replaces it.

Marks: **[T]** tried by hand by the owner, **[C]** calculated, **[E]** estimated, **[A]** assumed. Lengths in mm. Plate 17 was printed in plain PLA and tried on 17 December: it works best so far, with changes to make; see [plate 18](23-SLIDE_AND_PRESS.md).

![The parts](figures/cartridge.png)

## How it goes together

1. Push the bolt through the window from the stamp's side, as before.
2. Put the button into the cover from below. Its lips sit under the cover's ledges.
3. Lay both in the pocket, with the rib in the bolt's groove, and press the cover down until it clicks. An arm at each end of the cover springs in and catches under a notch in the pocket's end wall. It is meant to stay in for good.

## What is new

1. **A solid button with 1.5 lips on both sides,** the most that fits without making the housing bigger. Plate 15's feet caught 0.25 and 0.35; plate 16's 0.5. The grip on top is 2.2 wide, and the cover's rails are thinner (0.7 and 0.6) to make room. The faces that hold are square.
2. **The cover is the button's rail.** It prints upside down, so the ledges' holding faces are flat on top as printed. The button prints standing on its end, so its lips are crisp.
3. **The click is in the cover.** A thin beam along the rim's side, held at both ends, has a bump that drops into a notch in the button's lip at each end of the travel. The button has no spring left in it.
4. **Strong stops.** The walls at the ends of the cover, which the button hits, are 1.4 thick, and they bear on the pocket's end walls through the rails.
5. **A thicker bolt with a deeper groove.** Behind the part that goes into the wall, the bolt is 0.5 thicker below, so its groove is 1.3 deep instead of 0.8, and the rib is wider, 1.2 instead of 1.1. The wall behind the groove is 1.1. The bolt now prints on its side, so the rib's push runs along the printed layers instead of across them.
6. **Travel:** the bolt still moves 3.1 (the owner asked for at least 3).

**Two things asked for that do not work:**
- **A smaller window through the cutter's wall.** The bolt still has to pass through it. It has to be 0.5 taller instead, for the thicker bolt: 4.3 wide and 2.8 high. It is hidden behind the stamp.
- **Putting the bolt in from the housing side.** Even fully open, the bolt's nose is still 1.9 inside the wall. To lift it out from above, the pocket would have to be 2 longer, so the lock would stick out about 2 more beyond the rim. The CAD tried tilting it in: it clears the wall when tilted, but there is no room behind it to get there.

## Checked in the CAD **[C]**

On a straight piece of cutter ([data](data/cartridge.json)) and on the 45 mm test ring ([data](data/coupon17.json)):

- **Valid parts:** bolt, button, cover and cutter are each one valid solid; every print file is closed.
- **No overlaps** at any of nine places from open to shut. The only touch is the click's bump on the button's lip (0.09 mm³), on purpose. The rib keeps 0.38 or more from the housing.
- **Putting it together:** the bolt goes through the window, the button goes into the cover from below, and the two go into the pocket without touching anything. Only the cover's barbs meet the pocket on the way in, as they should, until they snap under their notches.
- **Nothing comes loose:**
  - The button pulled 0.4 any way but along its travel runs into the cover or the cutter.
  - The cover lifted 0.3 is caught by the barbs. Pushed 0.3 along the rim, it runs into the pocket.
  - The stamp is held both ways; the bite is 2.65. Nothing stands in the opening when open.
- **The stops:** 7.9 and 8.0 mm² of contact at the two ends.
- **The bolt stays straight:** turned 1 degree it is still free, at 2 degrees it touches.
- **The drive does not bind** at any friction from 0.15 to 0.45.

**Estimated [E]:**

| | |
|---|---|
| Pressing the cover in, once | about 4 N; the arms bend 0.75 with 2.3% strain |
| Pulling the cover out | the barbs shear at about 60 N |
| Click at each end | about 4 N; the beam bends 0.3 with 1.6% strain |
| The rib starts to give | about 14 N (plate 15: about 20; it is taller now) |
| The wall behind the groove gives | about 11 N, at least: along the layers now |
| The cover's end wall gives | about 32 N |

**Fit on cutters:**
- Three fit on 81 of 84 outlines ([data](data/placement-cart.json)). The 40 and 50 mm stars and the 40 mm goat take none.
- On circle 40, heart 50 and goat 75, three locks each, nothing overlaps ([data](data/cart-sets.json)).

**Test plate 17, sliced for the A1** in PLA Tough+: success, 44 minutes, 10.1 g. One warning: on one of the six covers the slicer sees a small part that hangs out on one side, most likely a barb's catch face, 0.65 wide. It prints without supports; that face may come out a little rough.

## What it costs

| | Plate 16 | Now |
|---|---|---|
| Beyond the 5 mm rim, straight edge | 3.5 | 4.4 |
| Beyond the rim, most curved place used | 5.2 | 7.0 |
| Along the rim | 16.5 | 21.6 |
| Outlines with three locks | 82 of 84 | 81 of 84 |
| Parts | 2 | 3 |

The cover's sides and the snap arms with their room cost about 1 outwards and 5 along the rim.

## Not known until printed

- Whether the cover's arms snap in cleanly, and hold, in PLA.
- Whether a 1.5 lip under a printed ledge holds the button with the cutter turned over and shaken.
- How the click feels, and whether 4 N is enough to keep the bolt where it is left.
- Whether the bump climbs the lip's notch every time, or wears in.

## Tried by the owner **[T]**

It works best of all so far. The click works at both ends, but the button is somewhat hard to slide, and there was still some binding, probably from the loose fit. The owner asked for a hole 1 mm shorter, a channel 0.2 mm narrower, no cut-outs at the cover's ends, and a button that is pushed down to unlock. All four are in [plate 18](23-SLIDE_AND_PRESS.md).

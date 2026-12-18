# The slide with a wedge button, after the trial of plate 15

17 December 2026. The owner tried plate 15, the [redrawn slide](20-STRONGER_SLIDE.md) with a rib and with a pin. This is the next version: the rib stays, the way the button is held is new. It is used in the same way, and it is still two parts.

Marks: **[T]** tried by hand by the owner, **[C]** calculated, **[E]** estimated, **[A]** assumed. Lengths in mm. This version is not printed.

![The parts](figures/wedge.png)

## What the trial showed **[T]**

Plate 15 was printed on the A1 in plain PLA (Bambu PLA Basic), not PLA Tough+.

1. **The slanted rib is better than the pin:** it glides better, and the bolt comes out and goes back more exactly.
2. **The wall behind the recess, where the drawn-back bolt goes, is far too thin.**
3. **The button barely has a foot to catch under the housing's ledges, and the ledges are too shallow.** With the cutter turned over, the buttons fall right through.
4. **The spring leaf on the buttons barely works.**
5. **The fit is loose:** the bolt goes out and back by itself, with nothing pushing it.
6. **The housing could be 0.5 shallower:** with the loose fit, the button can slip off the bolt's slanted groove.

The owner's idea: the button should be a wedge, so that it is squeezed as it is pressed into the housing.

## What the drawing says about it **[C]**

| | Plate 15 | Now |
|---|---|---|
| Blade-side foot under its ledge | 0.25 | 0.50 |
| Rim-side foot under its ledge, at the leaf's tip | 0.35 | 0.55 |
| Click: how far the bump climbs the hill | 0.17 (0.25 less the leaf's own press of 0.08) | 0.35 |
| Well below the feet | 0.95 deeper than the feet, down to the groove's floor | none under the rim-side foot; only the rib's lane stays deep |
| Wall behind the recess | 0.6 | 1.6 |

Printed, every one of these loses something more: small steps come out rounded, and overhangs sag a little **[A]**. A 0.25 catch is little more than half a printed line. That fits what the owner found.

![How the button is held](figures/wedge-hold.png)

## What changed

1. **Deeper catches, square as before.** Both feet now reach 0.5 or more under their ledges. Feet tops and ledge undersides stay square: the owner's rule. To keep the blade side of the well clear of the cutter's wall, the whole button sits 0.25 further out.
2. **A wedge.** Both feet are bevelled at the bottom: the blade side 0.5 at 45 degrees, the rim side as before. Press the button straight down: the blade-side bevel slides the whole button outwards and the rim-side bevel bends the leaf in. When both feet are past the ledges, the button snaps back towards the blade.
   - The rim-side ledge keeps the chamfer on top of it on one of the three housings only, as before.
   - This goes against the earlier rule of "only one chamfer, at the rim side's bottom edge". The wedge needs both.
3. **A longer leaf.** It runs 7.5 along the button instead of 6.1, so that it can bend 1.06 to let the deeper foot pass with about the same strain **[C]**.
   - In place it presses 0.15 into the rim's ledge instead of 0.08: it keeps the button against the blade side and holds it by friction.
4. **A clear click** at both ends. The bump stands out 0.6 and the hill 0.5, so that the bump climbs 0.35 past what the leaf already presses.
5. **A floor under the feet.** The rim-side foot stands on the well's floor, with 0.05 to spare, so the button cannot tip.
   - The blade side rests on the bolt, as before.
   - Only the rib's lane goes down to the groove's floor, wide enough for the button's sideways step on the way in.
   - The check finds that the button pressed down 0.1, or tipped 1 degree either way, runs into the housing.
   - This is how I read "0.5 shallower". It takes away the room the button had to tip and lift the rib out of its groove.
6. **The wall behind the recess** is 1.6 thick, four printed lines.
7. **The pin is dropped.**

## Checked in the CAD **[C]**

On a straight piece of cutter ([data](data/wedge.json)) and on the 45 mm test ring ([data](data/coupon16.json)):

- **No overlaps:**
  - Bolt and button are valid single solids.
  - Nothing overlaps while the bolt goes in first, the button goes in with its leaf bent, or the button slides from open to shut.
  - The only overlaps are where the leaf presses (0.3 mm³) and where the bump climbs the hill (0.47 mm³), both on purpose.
- **Room for the rib:** it keeps at least 0.33 from the housing in place and 0.26 on the way in.
- **Bore and stamp:**
  - 0 mm³ stands in the opening when open, and the stamp disc of plates 5 to 8 fits.
  - The stamp is held both ways, and the bite is 2.65.
- **The button stays put:** lifted 0.5, pushed 0.1 down or tipped 1 degree, it runs into the housing everywhere.
  - Stop areas: 10.7 and 9.4 mm².
- **The drive is unchanged:** it never binds from friction 0.15 to 0.45.
  - The rib gives at about 22 N, the bolt's wall at about 10 N, the end wall at about 84 N **[E]**.
- **Pressing in, once [E]:**
  - The leaf's tip moves 1.06. The strain is 2.6% for the soft leaf, 2.9% normal and 3.2% firm, for about 8, 12 and 17 N of push.
  - PLA bent that far once may whiten a little at the leaf's root **[A]**. That is why the plate has three leaves.
- **Click, at each end [E]:** about 1.9, 3.0 and 4.3 N for soft, normal and firm.
- **Test plate 16, sliced for the A1** in PLA Tough+: success, no warnings, 35 minutes, 8.5 g. All print files are closed.
- **Fit on cutters:** three fit on 82 of 84 outlines, as for plate 15 ([data](data/placement-wedge.json)). The 40 mm star takes none, the 40 mm goat two.
- **Whole cutters:** on circle 40, heart 50 and goat 75 with three locks each ([data](data/wedge-sets.json)), nothing overlaps while sliding, while the bolt or button goes in, or with the stamp. 0 mm³ stands in the opening when open.

## What it costs

- It stands out 1.0 more beyond the 5 mm rim than plate 15: 3.5 instead of 2.5 on a straight edge, 5.3 instead of 4.4 on the most curved place used. All of it is the thicker wall behind the recess; the wider button fits inside.
- Along the rim it is the same, 16.5.

## Not known

- **Grip:** whether the deeper catches hold when the cutter is turned over and shaken. Nothing is measured.
- **Snap-in:** whether a 0.5 square overhang on the feet prints clean enough to catch. The feet are printed hanging under the button.
- **Loose bolt:** whether friction from the leaf and the stronger click stop the bolt moving by itself.
- **Material:** plate 15 was tried in plain PLA. The strains above are about at what plain PLA takes once **[A]**.

# Plate 19: plate 17's slide with a rigid cover

18 December 2026, after [plate 18](23-SLIDE_AND_PRESS.md) failed. The owner: keep [plate 17](22-SNAP_COVER.md), the best so far, but get rid of the two side channels at the cover's ends, make the cover more rigid, tighten the fit, narrow the ledges to 1.0 if the fit is close enough, make it smaller where possible, and lower the window by 0.5 instead of 1.

Marks: **[T]** tried by the owner, **[C]** calculated, **[E]** estimated. Lengths in mm. Not printed.

![The parts](figures/cartridge3.png)

## What changed from plate 17

1. **No spring arms, no channels.** Each end wall of the cover is itself the spring: 0.9 thick, held only at the blade's side and free 0.3 short of the outer side. A barb on its outer face clicks under a notch in the pocket. It bends sideways, along the printed layers (the strong way; plate 18's arms bent across them and broke).
2. **Its room to bend is the button's travel.** Put the cover in with the button in the middle; the end walls spring in where the button is not. Once the button is at either end, the end wall it stands against cannot bend in, so the cover cannot come out while the lock is in use. The end wall is also the button's stop, backed by the pocket's end wall.
3. **A closed top.** A thin skin covers each end, 0.3 above the end wall. The cover is printed **right side up** so that the skin bridges over.
4. **Ledges 1.0 instead of 1.5, with a closer fit.** Printed right side up, flat ledges would sag; so their undersides are 45 degree slopes, which print cleanly, and the button's flanges slope to match. The slopes centre the button: 0.06 under the ledges, 0.08 at the sides (plate 17: 0.1 and 0.1).
5. **The window 0.5 lower** than plate 17: 2.3 high instead of 2.8 (plate 18's 1.8 was too tight). The bolt is 2.06 thick all along and still goes in through the window from the stamp's side.
6. **Bolt track 0.10 each side** (plate 17: 0.15; plate 18: 0.05, too tight). Six looser bolts with 0.15 are on the plate, marked by a small pit on top.
7. **A lighter click:** about 3.1 N (plate 17: about 4).

## Checked in the CAD **[C]**

On a straight piece of cutter ([data](data/cartridge3.json)), on the 45 mm test ring ([data](data/coupon19.json)) and on three whole cutters ([data](data/cart3-sets.json)):

- Every part is one valid solid; every print file is closed.
- Nothing overlaps from open to shut, except the click's bump on the button (0.05 mm³, intended).
- The end walls bent in clear everything with the button in the middle, and run into the button when it is at either end.
- The cover with the button goes in without touching; only the barbs meet the pocket on the way. Lifted 0.3, the cover is caught.
- Both bolts go in through the window from the inside of the ring.
- The drive does not bind at friction 0.15 to 0.45.
- Three locks fit on 82 of 84 outlines, two or more on 83 ([data](data/placement-cart3.json)). On circle 40, heart 50 and goat 75 nothing overlaps.

**Estimated [E]:** pressing a cover in about 10 N, end walls bend with 2.8% strain; barbs shear at about 70 N. Click about 3.1 N. The rib starts to give at about 14 N, the wall behind the groove at about 11 N (as plate 17).

**Sliced for the A1** in PLA Tough+: success, **43 minutes, 9.7 g, no warnings**.

## Size

| | Plate 17 | Plate 19 |
|---|---|---|
| Cover | 7.9 × 18.3 | 6.9 × 15.1 |
| Along the rim | 21.6 | 17.7 |
| Beyond the 5 mm rim | 4.4 | 4.4 |
| Parts | 3 | 3 |

## Not known until printed

- Whether the end walls click in firmly enough, and stay, with only a 0.2 catch.
- Whether 0.10 each side lets the bolt slide; the looser bolts are there to compare.
- Whether the sloped ledges slide smoothly or pinch.

# The slide, tightened, and a press-to-unlock button

17 December 2026, after the owner tried [plate 17](22-SNAP_COVER.md): "This version works best so far, but some modifications are needed." Plate 18 has both on one ring: the slide with the owner's changes, and a button that is pressed down to unlock, so that it can slide. Same cutter pocket, same bolt.

Marks: **[T]** tried by hand by the owner, **[C]** calculated, **[E]** estimated, **[A]** assumed. Lengths in mm. **Printed in PETG and tried on 18 December 2026: failed** (see the end).

![The parts](figures/cartridge2.png)

## The slide: what changed

1. **The window in the cutter's wall is 1 lower: 1.8 instead of 2.8.** The bolt still goes in through it from the stamp's side, as on plate 17, so the bolt is now 1.7 thick (was 2.06), its nose 1.56. The button and cover sit 0.43 lower to meet it, so the housing is no taller.
2. **The bolt's track and window are 0.2 narrower:** 4.1 instead of 4.3, 0.05 each side. Turned by 1 degree, the bolt now touches: it can no longer tip and bind.
3. **No cut-outs at the cover's ends.** The snap arms now hang from under a closed top, down into wells in the pocket's floor, and catch under notches there. Nothing shows from above.
4. **No cut in the housing's back wall** (the owner: "Dont include the cut out for the bolt"). The bolt goes in through the window from the inside of the ring, as on plate 17; the cover's end wall stops it at the back.

**Strength of the thinner bolt [E]:** its groove is 1.1 deep over a 0.6 floor. The rib starts to give at about 17 N (plate 17: 14) and the wall behind the groove at about 12 N (plate 17: 11), because the groove and rib now run lower and longer. The 1.7 bolt is not weaker where the rib pushes.
5. **Easier to slide, still clicking.** The click is lighter, about 2.6 N instead of 4. The button sits closer under its ledges (0.06 instead of 0.1), and its rib rides 0.05 over the groove's floor, so that it cannot tip either.

## The press-to-unlock button

- **How it works:** press the button's top down, then slide. It locks again by itself at the other end.
- **Inside:** the button's rim-side edge is a spring arm, held only at the button's front end. Near the arm's free end, a tooth sits in a notch under the cover at each end of the travel, square on both faces, so the button cannot slide. A pad on the arm stands 0.5 above the grip, so a finger on the top presses the pad first. The tooth drops 0.5 out of its notch, and the button slides. Between the ends the cover's ledge keeps the tooth down. At the other end the arm springs up and the tooth drops into the next notch.
- **No click beam:** the arm takes the beam's place, so nothing rubs while sliding except the arm on its ledge.
- **Same parts otherwise:** same cutter pocket, bolt and cover outline. Its cover differs only in the ledge over the arm, which is 0.45 higher, to give the arm room to go down over the bolt.

## Checked in the CAD **[C]**

On a straight piece of cutter ([data](data/cartridge2.json)) and on the 45 mm test ring ([data](data/coupon18.json)):

- **All valid:** every part is one valid solid and every print file is closed.
- **The slide:** nothing overlaps from open to shut; the only touch is the click's bump (0.05 mm³). The rib keeps 0.38 from the housing. The drive does not bind at friction 0.15 to 0.45. The stops still have 8 mm² each.
- **The bolt goes in:** through the window from the inside of the ring, it touches nothing, plain or loose. In the window it has 0.05 above and below and each side.
- **The covers:** they go in with the button without touching, and only the barbs meet the pocket on the way. Lifted 0.3, a cover is caught. Pushed 0.3 along the rim, it runs into the pocket.
- **The press button:**
  - At each end its tooth sits in its notch without touching. Pushed 0.3 along the rim, it is stopped after 0.1 by the tooth.
  - Unpressed between the ends, only the tooth meets the ledge, as it should: in the print the ledge keeps it pressed.
  - Pressed 0.5, it clears everything along the whole travel, with room over the bolt.
  - It goes into its cover from below, and both into the cutter, without touching.
- **Fit on cutters:** three fit on 82 of 84 outlines ([data](data/placement-cart2.json)), one more than plate 17. The 40 mm star and goat take none. On circle 40, heart 50 and goat 75 nothing overlaps, and the bolts drop in ([data](data/cart2-sets.json)).

**Estimated [E]:**

| | |
|---|---|
| Pressing a cover in, once | about 8 N; the arms bend 0.45 with 2.0% strain; catch 0.25 |
| Pulling a cover out | the barbs shear at about 140 N |
| Slide: click at each end | about 2.6 N (plate 17: about 4) |
| Press button: press to unlock | about 3.5 N; the arm bends with 2.7% strain |
| The rib starts to give | about 17 N (plate 17: 14) |
| The wall behind the groove gives | about 12 N (plate 17: 11) |

**Test plate 18, sliced for the A1** in PLA Tough+: success, 45 minutes, 10.1 g. It has a second set of six bolts, 0.05 narrower each side (0.10 room), marked by a small pit on top near the back end, in case 0.05 is too tight to print. One warning, on one slide cover: the slicer sees a part that hangs out on one side. It is most likely the click beam, which is bridged in printing; the press covers, which have no beam, have no warning.

**The press cover:** the thin walls at its two ends are the snap arms that hold it in the pocket. It has no click beam; the button's spring arm and tooth do that job.

## What it costs

| | Plate 17 | Plate 18 |
|---|---|---|
| Beyond the 5 mm rim, straight edge | 4.4 | 4.4 |
| Beyond the rim, most curved place used | 7.0 | 6.9 |
| Along the rim | 21.6 | 20.9 |
| Outlines with three locks | 81 of 84 | 82 of 84 |
| Parts | 3 | 3 |

The press button is 1.2 wider than the slide button inside the same cover outline, and its pad stands 0.5 higher.

## Not known until printed

- Whether 0.05 each side is a sliding fit for the bolt in PLA, or too tight. The plate has looser bolts with 0.10 to compare.
- Whether the 1.7 bolt slides through the 1.8 window without catching.
- Whether the press button's arm springs back every time, and whether its 0.45 tooth holds a hard push.
- Whether pressing and sliding with one finger feels natural.

## Tried by the owner: failed **[T]**

The covers' spring tabs broke off easily, the 1.8 window was too tight for the bolt, and the press-to-unlock button looked flimsy. The hanging arms bend across the printed layers, the weak way; plate 17's arms bend along them. Both the hanging arms and the press button are dropped. The owner: keep plate 17's cover without the small channels on top, and lower the window by 0.5 rather than 1.

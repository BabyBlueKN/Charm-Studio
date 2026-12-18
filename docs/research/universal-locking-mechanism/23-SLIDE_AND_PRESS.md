# The slide, tightened, and a press-to-unlock button

17 December 2026, after the owner tried [plate 17](22-SNAP_COVER.md): "This version works best so far, but some modifications are needed." Plate 18 has both on one ring: the slide with the owner's changes, and a button that is pressed down to unlock, so that it can slide. Same cutter pocket, same bolt.

Marks: **[T]** tried by hand by the owner, **[C]** calculated, **[E]** estimated, **[A]** assumed. Lengths in mm. Not printed.

![The parts](figures/cartridge2.png)

## The slide: what changed

1. **The window in the cutter's wall is 1 lower: 1.8 instead of 2.8.** It now fits the bolt's nose closely, 0.12 above and below. The bolt is therefore thin (1.56) wherever it goes into the wall, and 2.06 thick behind it, where the groove is.
2. **The bolt's track and window are 0.2 narrower:** 4.1 instead of 4.3, 0.05 each side. Turned by 1 degree, the bolt now touches: it can no longer tip and bind.
3. **No cut-outs at the cover's ends.** The snap arms now hang from under a closed top, down into wells in the pocket's floor, and catch under notches there. Nothing shows from above.
4. **The bolt goes in from above.** It no longer passes the low window, so it is dropped into its track, 1.95 further out than open, through a slot in the housing's back wall, and slid in. A plug on the cover fills that slot and is the bolt's back stop. It shows as a flush block on the housing's back.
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
- **The bolt goes in:** dropped from above and slid in, it touches nothing. Through the window from the stamp's side it no longer passes, on purpose.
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
| The rib starts to give | about 14 N |
| The wall behind the groove gives | about 11 N |

**Test plate 18, sliced for the A1** in PLA Tough+: success, 49 minutes, 10.5 g. It has a second set of six bolts, 0.05 narrower each side (0.10 room), marked by a small pit on top near the back end, in case 0.05 is too tight to print. One warning, on one slide cover: the slicer sees a part that hangs out on one side. It is most likely the click beam, which is bridged in printing; the press covers, which have no beam, have no warning.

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
- Whether the bolt drops in and the cover's plug goes into its slot easily.
- Whether the press button's arm springs back every time, and whether its 0.45 tooth holds a hard push.
- Whether pressing and sliding with one finger feels natural.

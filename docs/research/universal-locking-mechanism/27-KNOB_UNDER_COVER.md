# Plate 21: the half-turn knob under a snap-in cover

18 December 2026, the owner's change to [plate 20](26-HALF_TURN_KNOB.md): no spring on the knob; a cover over the knob, like the slide's; dimples on the knob and the spring in the cover.

Marks: **[C]** calculated, **[E]** estimated. Lengths in mm. Not printed.

![The parts](figures/knob2.png)

> **Superseded by [plate 23](28-COMPACT_PAIR.md); do not print plate 21.** Codex's review (LK-02) found that this knob's print file stands on its pin, with the hub's underside unsupported 1.35 mm above the bed. Plate 23 prints the knob upside down.

## How it works

- **Three loose parts:** the bolt (as plate 19's, in through the window from the stamp's side), the knob and the cover.
- **Half a turn moves the bolt 3.1** by a pin under the knob in a groove across the bolt. Grip pointing at the stamp (the small pit on the grip): shut.
- **The stamp cannot open it.** At shut and at open the pin is in line with the bolt: a push on the bolt gives no turn at all [C].
- **A hand cannot open it by a brush.** The cover has two springs: straight beams either side of the knob, each held at both ends, with a ridge in its middle. The knob has two upright grooves (dimples) on opposite sides. At shut and at open both ridges sit in the grooves; in between they are pushed out 0.15. Turning out of a click needs about **41 N mm** [E], about 17 N at one end of the grip: a firm, deliberate twist, the same in both directions.
- **The springs bend the strong way.** They stand free of the cover's top (a 0.3 gap) and bend sideways, along the printed layers, about 2.3% strain [E].
- **The cover holds the knob down** with a 45 degree cone over the knob's top; the cover snaps into the pocket by its end walls, as plate 19's (press in about 8 N; the barbs shear at about 70 N [E]).

## Put together

*Corrected after Codex's review (LK-02): the bolt must be pushed fully out before the shut knob goes in; half way, the pin misses its groove by 1.55 mm.*

1. Ring blade side up. Bolt in from the inside of the ring, groove up, out through the window, and push it **all the way out** (shut).
2. Push the knob into the cover from below, grip up through the hole, grip lined up with the cover's long sides (the springs' ridges in the knob's grooves).
3. Turn the knob so its grip points at the stamp (shut, like the bolt), hold both over the pocket, let the pin drop into the bolt's groove (move the bolt a little if it does not drop in freely), and press the cover down until both ends click.

## Checked in the CAD **[C]**

On a straight piece of cutter ([data](data/knob2.json)), the 45 mm ring ([data](data/coupon21.json)) and three whole cutters ([data](data/knob2-sets.json)):

- Every part is one valid solid; every print file is closed.
- Turning from shut to open, nothing overlaps except the ridges pressing the knob between the clicks (0.05 mm³ each, intended; none at shut and open).
- The knob goes into the cover from below without touching; knob and cover go into the pocket without touching (barbs aside). Lifted 0.3, the knob runs into the cover's cone and the cover's barbs run into their notches.
- The bolt goes in from the inside of the ring.
- Three fit on 83 of 84 outlines, two or more on all 84. On circle 40, heart 50 and goat 75 nothing overlaps.

**Estimated [E]:** the pin starts to bend at about 40 N on the bolt.

**Sliced for the A1** in PLA Tough+: success, **42 minutes, 9.5 g, no warnings**.

## Size

| | Plate 19 slide | Plate 20 knob | Plate 21 knob under a cover |
|---|---|---|---|
| Along the rim | 17.7 | 10.6 | **13.7** |
| Beyond the 5 mm rim | 4.4 | 5.2 | 5.0 |
| Housing top above the rim | 4.9 | 5.4 | 6.1 |
| Top of the grip | 7.7 | 7.4 | 8.1 |
| Loose parts per lock | 3 | 2 | 3 |

## Not known until printed

- Whether 41 N mm feels right: firm enough not to move by accident, easy enough with one thumb and finger on a 4.7 grip.
- Whether the 0.25 ridges and grooves print sharp enough to click clearly.
- Whether the cover's top bridges cleanly over the springs (the slicer gave no warning).

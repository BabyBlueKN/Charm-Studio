# Plate 20: a half-turn knob, a different lock

18 December 2026. The owner asked for a different lock mechanism alongside Codex's reversed slide ([24](24-REVERSE_SLIDE.md)). This one is Claude's.

Marks: **[C]** calculated, **[E]** estimated. Lengths in mm. Not printed.

![The parts](figures/rotary.png)

> **Superseded by [plate 21](27-KNOB_UNDER_COVER.md) on 18 December; do not print.** Checking the click on the owner's questions, Claude found that the knob's spring, as drawn, is joined to the hub along its bottom edge: it would bend across the printed layers, like plate 18's tabs that broke, and the 13 N mm click below was wrongly estimated for an arm free at one end. Its one-sided arm would also have clicked differently in each direction, and a hand could twist it open against a light click. The owner then asked for the knob under a cover, with dimples on the knob and the springs in the cover.

## How it works

- **Two loose parts:** the bolt and the knob. No cover, no spring arms.
- **Half a turn moves the bolt 3.1.** A pin under the knob sits in a groove across the bolt. Grip pointing at the stamp: shut. Half a turn: open.
- **The stamp cannot open it.** At shut and at open the pin is in line with the bolt, so a push on the bolt cannot turn the knob (calculated: no turning force at all at either end).
- **It holds itself in with a twist, like a bayonet.** Two lugs at the knob's foot turn under a lip in the cutter. The lugs and the notches are of different widths, so they line up at only one place: a quarter turn beyond open. There the knob lifts out, and that is how it goes in.
- **A click at shut and at open:** a small bump on a short arc spring in the knob's hub drops into a dimple. The arc bends along the printed layers.

## Put together

1. Bolt in through the window from the inside of the ring, as on plate 19; leave it half way.
2. Knob in from above at the release turn (grip across the rim, a quarter turn past open), pin into the bolt's groove.
3. Turn it towards shut. It clicks at shut and at open.

## Checked in the CAD **[C]**

On a straight piece of cutter ([data](data/rotary.json)), the 45 mm ring ([data](data/coupon20.json)) and three whole cutters ([data](data/knob-sets.json)):

- Every part is one valid solid; every print file is closed.
- Nothing overlaps while turning from shut to open, except the click's bump (0.02 mm³, intended).
- The knob goes in at the release turn without touching. Lifted 0.3 at shut, at open and on the way, it runs into the lip; only at the release turn does it come free.
- **Three fit on all 84 outlines**: the first lock in this study to do so. On circle 40, heart 50 and goat 75 nothing overlaps.

**Estimated [E]:** turning out of a click takes about 13 N mm (a light click; the lock does not rely on it). The pin starts to bend at about 40 N on the bolt, the lugs shear at about 56 N. The arc spring bends with 2.1% strain.

**Sliced for the A1** in PLA Tough+: success, **36 minutes, 8.5 g, no warnings**.

## Size

| | Plate 19 slide | Plate 20 knob |
|---|---|---|
| Along the rim | 17.7 | **10.6** |
| Beyond the 5 mm rim | 4.4 | 5.2 |
| Top of the grip above the rim | 7.7 | 7.4 |
| Loose parts per lock | 3 | **2** |

## Not known until printed

- **Turning half a turn with one thumb on a 6.4 knob**: is it easy enough? This is the main question.
- The pin is printed upright, so it bends across the layers; 40 N is the estimate with half the strength left.
- Whether the bayonet lip, printed as a 45 degree slope, holds well.
- Whether the knob can come out by accident at the release turn: it has to be lifted there.

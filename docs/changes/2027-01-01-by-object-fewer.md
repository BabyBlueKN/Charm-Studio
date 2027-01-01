## Changelog

### Fixed

- Plates printed one color after another: two parts may share a plate corner to corner. Two plates were asked for where the way between the corners was long enough for the print head.
- Objects that are equally high are printed filament by filament, so that no change of filament is made for nothing.
- A long part that fits the plate only at an angle between two steps of 5 degrees is turned to that angle, instead of being called too large.
- Time and grams of a plate with the plain kind of support are reckoned with numbers of its own, not with those of branches. Two small tables on the X2D were said to take 116 minutes where Bambu Studio says 63; now it is 65.

## Test results

### Fewer plates and changes, sliced

- Sliced with Bambu Studio 02.09.02.65, not printed: two boxes of 91 mm on one plate of the A1 take 77 min (two plates: 85), three equally high objects one change of filament (21 min; before two, 24 min), and a part 325 mm long fits the X2D at 47.5 degrees.
- Plain support on 11 sliced plates, without three that have overhangs of thin bars: the time is off by 19 % at most (before up to 83 %), the grams by 15 % (before 47 %). Under bars 2 to 4 mm wide the support is much wider than the bar: there the grams are still up to 52 % too low, and the time up to 36 %.

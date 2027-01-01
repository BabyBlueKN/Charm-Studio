## Changelog

### Fixed

- Plates printed one color after another: two parts may share a plate corner to corner. Two plates were asked for where the way between the corners was long enough for the print head.
- Objects that are equally high are printed filament by filament, so that no change of filament is made for nothing.
- A long part that fits the plate only at an angle between two steps of 5 degrees is turned to that angle, instead of being called too large.
- Time and grams of a plate with the plain kind of support are reckoned with numbers of its own, not with those of branches. Two small tables on the X2D were said to take 116 minutes where Bambu Studio says 63; now it is 69.
- Branches of support stand on a wide foot, so a part that needs them keeps at least 10 mm more room from the next one. On a real figure the print head had 59 mm where the X2D needs 60.
- The grams of support: more under narrow places, as support is wider than what it holds, and up to three times as much under level places where the layers follow the shape, as in every profile for figures. The time goes with it.

## Test results

### Fewer plates and changes, sliced

- Sliced with Bambu Studio 02.09.02.65, not printed: two boxes of 91 mm on one plate of the A1 take 77 min (two plates: 85), three equally high objects one change of filament (21 min; before two, 24 min), and a part 325 mm long fits the X2D at 47.5 degrees.
- Room on three real figures with brim and support, measured in the sliced layers: at least 87 mm on the A1, where 73 are needed, and 73 on the X2D, where 60 are needed; before 66 and 55. No figure of four needs a plate more, in 24 ways.

### Support in the estimate, sliced

- Plain support on 14 plates of made-up shapes: grams 7 % off at most (before 52 %), time 19 % (before 83 %).
- Trees on 12 plates with layers that follow the shape: grams 6 % off at most, apart from one of thin arches (19 %); before 10 to 46 % too low. Time 15 % off at most; before 47 %.
- Under a narrow ledge 30 mm high, next to a wall, trees still take up to 40 % more than is said. Not looked at on a printer with a tool for each filament.

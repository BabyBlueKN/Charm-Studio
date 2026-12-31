## Changelog

### Grams left on a roll

The filament list and the print counter now use the same roll weights as the print plan. If a row says more is left than the rolls can hold, the list still shows the entry and its warning. When a print uses that row, the count starts at the most the rolls can hold. Undo brings the entry back.

## Test results

### Two roll counts, and slanted color borders

Two 1 kg rolls showed 2.9 kg in the list total. They now show 2 kg. On a 250 g roll entered as 900 g, a 200 g print left 700 g. It now leaves 50 g, reports 200 g used and restores the 900 g entry on undo.

A tighter limit for color borders on large triangles was tried and taken out again: it kept the teeth of the triangles. A new test holds what is right today: on triangles of 1.5 mm a slanted border is 0.93 mm off its line as painted and 0.37 mm after Prepare. With the tighter limit it stayed at 0.93 mm.

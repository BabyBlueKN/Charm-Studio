## Changelog

### Changed
- The print time and the grams shown before slicing come closer to Bambu Studio, mostly for hair, small details and support. The app now counts:
  - strips too narrow for a second wall, for both ways of making walls
  - the turns between short filling lines, and the lines along the walls between them
  - smoothing of the top
  - slower heads, and profiles that go round the walls instead of over them, on the way from one part of a layer to another
  - support printed with a filament of its own, with its changes, its grams and the pace of its nozzle
  - support left out under places too small for it, and the layers where another filament touches the part closer to what Bambu Studio prints
  - long straight support under flat faces, which is quicker than small branches
- A list of layer heights that does not end at the top of all that is printed in its object (also posts, feet and purge pieces), or has another first layer than the file, is left out, as Bambu Studio drops it and prints the usual layers.
- The "?" beside the ways to print says how near the "≈" figures are: 6 of 10 plates came within a tenth of Bambu Studio, and with much support or many changes of filament it can be off by half. Before, it promised more.
- Two shapes that reach into each other weigh the same as one, also where their walls run straight along the plate.
- `solidCost` tells the time and grams of one solid by the same clock, for supports the app makes.

## Test results

### Print time against Bambu Studio
- Sliced plates from before, read without changing them: A1, X2D and H3C, 0.2 and 0.4 mm nozzles, layers of 0.08 to 0.2 mm, with and without support.
- 55 plates that were not looked at while the numbers were set. Within 10 % of the slicer's time: 25 before, 33 now. Within 20 %: 41 before, 45 now. Farthest off: 77 % before, 62 % now. One fix, for lists of layer heights, was found on these plates and changed two of them.
- On 26 of these 55 the grams are within 10 % of the slicer's. There the time is within 10 % on 24 (16 before), and the farthest is 21 % too short.
- On the other 29 the app has the wrong amount of plastic: support, prime tower, or changes of filament. There 9 of 29 are within 10 %, the same as before.
- 54 plates were used to set the numbers: 44 within 10 % before, 52 now, farthest off 14 %.
- 14 made-up files with variable layers, two domes one after another with purge pieces, houses and tips with a thin post, 15 to 61 mm high: the time is that of the list in all 14. Before the end was compared with the whole object, it was wrong in 7, by up to a third.
- 18 tests of the estimate passed on made-up shapes, eight of them new. The measure is the slicer's own time, not a clock beside a printer.
- `tools/bambu/time-table.ts` prints this comparison for any folder of sliced plates.

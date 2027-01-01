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
- 55 plates that were not looked at while the numbers were set. Within 10 % of the slicer's time: 25 before, 35 now. Within 20 %: 41 before, 46 now. Farthest off: 77 % before, 62 % now. One fix, for lists of layer heights, was found on these plates and changed two of them.
- On 26 of these 55 the grams are within 10 % of the slicer's. There the time is within 10 % on 24 (16 before), and the farthest is 21 % too short.
- On the other 29 the app has the wrong amount of plastic: support, prime tower, or changes of filament. There 11 of 29 are within 10 % (9 before).
- 56 plates were used to set the numbers: 48 within 10 % now, farthest off 32 %. It was 54 and 14 % before the two mends below.
- All 24 made-up files of `tools/bambu/numbers.test.ts` pass with their limits unchanged. Three had failed, for two reasons:
  - The way round the walls was counted between all lines. Bambu Studio goes round only to another part of the layer: with and without that setting, six plates of small parts sliced 44 to 158 s apart, 601 s together. The app counts 605 s.
  - Layers where another filament touches the part were counted too few: 202 changes of filament on an H3C figure, now close to the slicer's 236.
- Still short: within one hollow or bent piece the slicer goes round its walls too. On four hair plates that is 20 to 130 s, 1 to 3 % of the time, and the app does not count it.
- 14 made-up files with variable layers, two domes one after another with purge pieces, houses and tips with a thin post, 15 to 61 mm high: the time is that of the list in all 14. Before the end was compared with the whole object, it was wrong in 7, by up to a third.
- 20 tests of the estimate passed on made-up shapes, ten of them new. The measure is the slicer's own time, not a clock beside a printer.
- `tools/bambu/time-table.ts` prints this comparison for any folder of sliced plates.

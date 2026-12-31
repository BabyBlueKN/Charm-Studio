## Changelog

### Changed
- The print time and the grams shown before slicing come closer to Bambu Studio, mostly for hair, small details and support. The app now counts:
  - strips too narrow for a second wall, for both ways of making walls
  - the turns between short filling lines, and the lines along the walls between them
  - smoothing of the top
  - slower heads, and profiles that go round the walls instead of over them
  - support printed with a filament of its own, with its changes, its grams and the pace of its nozzle
  - long straight support under flat faces, which is quicker than small branches
- Two shapes that reach into each other weigh the same as one, also where their walls run straight along the plate.
- `solidCost` tells the time and grams of one solid by the same clock, for supports the app makes.

## Test results

### Print time against Bambu Studio
- 86 plates that were sliced before (A1 and X2D, 0.2 and 0.4 mm nozzles, layers of 0.08 to 0.2 mm, with and without support), read without changing them. Within 10 % of the slicer's time: 60 before, 74 now. Within 20 %: 79 before, 84 now. Farthest off: 85 % before, 26 % now.
- 54 of the 86 were used to set the numbers. The other 32, whose grams were 10 to 20 % off before, went from 16 to 22 within 10 %.
- Still off: one plate of hair with support (26 % too long) and one test table with a second filament under it (24 %). Tall trees of support are counted too light, so four plates with much support come out 14 % too short.
- 16 tests of the estimate passed on made-up shapes, six of them new. The estimate's time is compared with the slicer's own count, not with a clock beside a printer.
- `tools/bambu/time-table.ts` prints this comparison for any folder of sliced plates.

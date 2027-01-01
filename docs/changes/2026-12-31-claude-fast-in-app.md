## Changelog

### Changed
- Fast, for the parts of a figure, is now the fastest way to print them. It takes the profile of your printer whose lines are done first, fills parts only where a top needs holding up, and lays solid layers only where they count. On a sliced plate of seven parts for the A1 that is 54 minutes and 18 g instead of 1 hour 21 and 34 g. Not printed yet. Designs and cookie cutters print as before.
- Figures no longer go around walls from the start, which took a little longer. You can still turn it on under "Go around walls".
- Saving a list of several files makes each file once instead of laying everything out twice, and packs it quicker.

### Fixed
- The time and weight shown before slicing now know a light filling and solid layers that are only partly laid.

## Test results

### Fast for figures
- `quick.test.ts`: on every printer with a 0.4 mm nozzle neither the usual nor the thickest layers would be faster with the same settings, by the estimate of the page.
- `named.test.ts`: each value written to a file is compared with Bambu Studio's profiles, for five printers, four profiles and three print orders. All that differ are named for Bambu Studio, and a file printed by object says so at its plate.
- Sliced with Bambu Studio for the A1, not printed.

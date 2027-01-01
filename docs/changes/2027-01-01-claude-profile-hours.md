## Changelog

### Fixed
- Print: the hours on the cards of Speed, Balanced and Quality were too high for a figure with support, by 5 to 25 %. The slicer gives such support layers of its own, as thick in every profile, and the app counted them as fine as those of the figure.

## Test results

### The hours of the four profiles against the slicer
- 2027-01-01, claude/profile-hours: 16 new cases in `tools/bambu/numbers.test.ts`, sliced with Bambu Studio's command line: Speed, Balanced, Quality and Ultra on the A1 and the X2D, each with a made-up figure on support and with six parts by color. Before: up to 25 % off in time. Now all 16 are within 8 % in time and 4 % in grams. In the sliced figure the support had 582 layers of its own, five of them shared with the part. Nothing was printed.

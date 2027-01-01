## Changelog

### Print time and part placement

The time for plates with tall thin parts is closer to the slicer.
A color goes on one plate more often, as its parts are also tried turned. The room between parts and the order stay the same.

## Test results

### Synthetic plates on A1 and X2D

Compared the Print calculation with 68 saved Bambu Studio 02.09.02.65 slices at 0.4 mm, keeping layouts fixed. Median absolute error fell from 10.96% to 3.65%, worst from 98.44% to 17.55%, and the count above 15% from 26 to 1. The largest increase was 2.05 percentage points. Four thin posts on X2D still took less time in the slicer.

The 3 mm base and 55 mm post shared 15 layers. Sampling above the base gave its top about 30,032 fill lines instead of about 266. The first layer used 105 mm/s for fill and 50 for walls. The remaining 260 post layers reached the 20 mm/s cooling limit. The plate had no brim. A second case with a brim took about 13 seconds for the brim alone.

The base and post test failed on both printers before the fix. The square and four rectangles took two plates before the placement fix. The new single A1 plate sliced in an estimated 8,503 seconds. Across 49 projects, 48 kept their plate counts and one used fewer. The 30-part, 12-color test case took 1.34 seconds before and 1.43 after (median of seven runs after warmup).

Self-review only. No browser check, full profile audit, save and reopen check, or physical print.

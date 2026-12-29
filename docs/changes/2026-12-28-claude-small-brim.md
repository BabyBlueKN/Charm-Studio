## Changelog

### 2026-12-28 - A brim that holds small parts (W-81)

- A part with a small foot gets a brim that touches it, by itself, however the figure is printed. Before, this was done only when printing by color, and by the area of the foot alone. Now the area counts against sliding, and the width against the height through the middle of the weight (`smallBrim.ts`, numbers in `smallBrimDefaults`).
- The brim is as narrow as will do, 2 to 6 mm. It lies in the holes only, when the outside shows later, the holes do not, that is enough, and the part is not tall on little: a brim in a hole does not stop it tipping.
- Only such a part goes without the gap and without the drawn-in first layer. Parts of one color that are one object share them.
- A small part of which nothing hangs goes without the slicer's support: Bambu Studio set some round a tiny foot and then left the brim out. "Support slopes flatter than" above 45 degrees counts here too.
- The Print tab says so in one line, with "Leave it out". Brim set to None does the same for one part.

## Test results

### 2026-12-28 - Small parts and their brim, measured in the sliced first layer

Sliced with the installed Bambu Studio, PLA Basic, `tools/bambu/brim-check.ts`. Nothing was printed: how the parts hold, and how the brim comes off, is not proven. "Touches": the share of the outer wall in the first layer with brim right against it. "Before": without the settings of this change.

| Shape | X2D 0.4: before, after | X2D 0.2: before, after | A1 0.4: before, after |
|---|---|---|---|
| Button, 9 mm | 0 %, 100 %; 0.18 to 0.20 g, 6.6 to 6.7 min | 0 %, 100 %; 0.18 to 0.19 g, 8.5 to 8.7 min | 0 %, 100 %; 0.25 to 0.27 g, 8.3 to 8.4 min |
| Thin ring | 0 %, 100 %; 0.11 to 0.13 g, 6.2 to 6.3 min | 0 %, 100 %; 0.12 to 0.13 g, 7.3 to 7.5 min | 0 %, 100 %; 0.18 to 0.20 g, 7.9 to 8.0 min |
| Cone on its tip | 0 %, 100 %; 0.46 to 0.36 g, 8.9 to 8.2 min | 0 %, 100 %; 0.41 to 0.35 g, 14.4 to 13.2 min | 0 %, 100 %; 0.53 to 0.43 g, 12.4 to 11.7 min |
| Crescent | 0 %, 100 %; 0.15 to 0.17 g, 6.6 to 6.7 min | 0 %, 100 %; 0.15 to 0.16 g, 8.1 to 8.3 min | 0 %, 100 %; 0.22 to 0.24 g, 8.3 to 8.4 min |
| Post, 40 mm | 0 %, 100 %; 0.79 to 0.81 g, 13.4 to 13.5 min | 0 %, 100 %; 0.79 to 0.80 g, 34.6 to 34.9 min | 0 %, 100 %; 0.86 to 0.88 g, 22.2 to 22.2 min |
| Eye | 0 %, 100 %; 0.18 to 0.20 g, 6.8 to 6.8 min | 0 %, 100 %; 0.17 to 0.18 g, 8.5 to 8.7 min | 0 %, 100 %; 0.24 to 0.26 g, 8.7 to 8.8 min |
| Hook that needs support | 0 %, 76 %; 0.39 to 0.42 g, 8.7 to 8.8 min | 0 %, 85 %; 0.35 to 0.37 g, 15.2 to 15.6 min | 0 %, 75 %; 0.45 to 0.49 g, 12.2 to 12.4 min |

- Without the change only the post got a brim from the slicer, 0.15 to 0.24 mm away from it. The others got none.
- Button and ring on the A1: a ring with the usual gap is 0.15 mm away, with a gap of 0 still 0.05 mm, and it touches only when the first layer is not drawn in either.
- Open: next to support that a part needs, the slicer leaves the brim out (the hook).

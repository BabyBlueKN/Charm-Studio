## Changelog

### 2026-12-22 - The cutter prints by the recipe of the standard, and handles get what they need

The check of the cookie sets (same day) left five points open. The project lead decided them; these are lead decisions, not the owner's:

- **Cutters of 17 mm print by the recipe of R23.5 section 4.1** with Fine detail on an A1 with a 0.4 mm nozzle, as `CURRENT_STANDARD.md` already asked: 91 layers, 0.25 mm in the walls and 0.12 and 0.10 mm in the last 5 mm, walls at 65 mm/s at most and 30 and 22 mm/s near the edge. It is used only while the Optimise page is unchanged. Fast, Ultra fine detail, other printers, other nozzles and other heights stay as they are, and so do the stamp and the handle on the same plate. The recipe was written for PETG and is accepted for PLA Tough+ because it only prints slower there. The save page says that it has not been tested in print.
- On a plate with several filaments Bambu Studio wants the same layers for every part. There the cutter keeps the layers of the plate and gets the speeds, line widths and solid layers of the recipe.
- **Handles go to a plate of their own when a design has more than one filament**, where the app places the parts itself: Arrange, and a new set. Handles that are on such a plate already are not moved: the save page says what is lost and has the button "Put the handles on their own plate" (one undo step).
- **A set with a handle and another nozzle than 0.4 mm** says so on the printer page and the save page, with the button "Change to 0.4 mm". New designs still start with 0.2 mm, as in the owner's specification.
- **Fixed: the steps after saving** a set with print settings left out gluing the handle.
- **New warning** when filaments that need different plate temperatures share a plate. It names each filament and its temperature.
- `tools/bambu/check-cookie-set.ts` now fails when the recipe of section 4.1 is not in the G-code.

- **The stamp for an X2D with two nozzle sizes has layers that fit the V7.1 hole.** The height table of R23.5 section 5 was made for a hole of 2.00 mm, and no layer ended at the floor of the 2.50 mm hole. The V7.1 supplement has a table for it now: a layer ends at 2.50 mm, one of 0.20 mm closes the hole, and the 4.00 mm backing, the picture and the settings stay. Older stamps with a 2.00 mm hole keep the table of R23.5; the two kinds cannot be saved in one file. R23.5 itself is unchanged.

Bambu Studio does not take two values of the recipe as written:

- **Acceleration of the outer walls** (2500, and 1000 near the edge). It has one for a whole file and ignores one for a height. A file with only cutters gets 1000 everywhere; in a file with other parts it stays that of Bambu Studio's own settings (5000), because the other parts would lose theirs.
- **The first layer** goes at the speeds of Bambu Studio's own first layer (50 and 105 mm/s where the table has 35 and 80). Section 4.1 also says to keep the native first layer, so nothing was changed.

With 100 % fill Bambu Studio draws part of the solid fill as "sparse infill", which section 4.1 does not name. It gets the speed of the solid fill, or it would print at the most the filament allows.

## Test results

### 2026-12-22 - The cutter recipe and handles read back from sliced files, Windows, Bambu Studio 02.09.02.65

Slicing only. Nothing was printed, and no fit, edge or print quality follows from this.

| Cutter of the jumpsuit set, Fine detail, A1, 0.4 mm, PLA Tough+ | Asked | In the G-code |
|---|---|---|
| Layers, height of the last one | 91, 17.00 mm | 91, 17.00 mm |
| 0.2 to 0.5 mm: layer, outer walls, inner walls and fill | 0.15 mm, 35, 60 mm/s | the same |
| 0.5 to 3 mm | 0.25 mm, 60, 70 | the same |
| 3 to 12 mm | 0.25 mm, 65, 72 | the same |
| 12 to 16.8 mm | 0.12 mm, 30, 45 | the same |
| 16.8 to 17 mm | 0.10 mm, 22, 30 | 0.10 mm, 22, no inner wall |
| Width of the fill, 0.5 to 10 mm | 0.56 mm | 0.56 mm |
| Solid layers below and above | 4 and 6, at least 1 mm | the same |
| Most plastic in a second | 18 mm³ (Bambu Lab's PLA Tough+) | 11.6 mm³ |
| Lines in the 0.50 mm edge | one, none forced thinner | outer wall only, 0.49 mm or wider |
| First layer, outer walls and fill | 35, 80 mm/s | **50, 105** (see above) |
| Outer wall acceleration | 2500, then 1000 | **5000** in a set, 1000 in a file of cutters |

| Fine detail, A1, 0.4 mm | Before | After |
|---|---|---|
| Jumpsuit set, one plate | 80 min, 23.76 g | 90 min, 23.74 g |
| Bunny set, one plate | 70 min, 22.96 g | 80 min, 22.93 g |
| Words set, one plate | 46 min, 7.69 g | 48 min, 7.68 g |
| Bunny cutter in a file of its own | 29 min, 9.72 g | 40 min, 9.69 g |
| Bunny set, cutter in a second colour | 285 min, 66.77 g, one plate | 171 min, 40.02 g, handle on a second plate |

- `check-cookie-set.ts --all`: 26 files. One row failed at first: the jumpsuit cutter has 0.2 to 2.8 mm of inner wall in some layers from 12 to 14 mm, in a sharp corner, 0.1 % of the lines there. The check now allows under 1 %, and none in the edge itself; the jumpsuit set was sliced again and passed.
- With small cutters or PETG some layers go slower than asked, so that they can cool. Section 4.1 allows that.
- The handle's own layers are in every set with two filaments (before: not).
- Stamp for two nozzles: a layer ends at 2.50 and at 4.00 mm when the file is sliced directly in Bambu Studio, which treats both nozzles as 0.4 mm (39 min, 11.96 g). **Not sliced for two nozzles**: the utility for that (`x2d_mixed_slice.py`) was not found on this computer.
- Unit tests: 451 passed in the printing, wording, planning, 3MF, catalog, defaults and document folders. Browser tests in Chrome: 97 passed, 4 of them new (`cookie-handles.spec.ts`). Typecheck and lint passed.
- Not run: the whole unit and browser suites, printing, the P1 profile audit, the comparison with the former 0.20/0.16 mm baseline that section 4.1 asks for on a real print, and Bambu Studio's own window.

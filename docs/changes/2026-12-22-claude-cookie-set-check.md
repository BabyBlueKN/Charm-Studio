## Changelog

### 2026-12-22 - Cookie sets checked in sliced files, and what was not as the standard asks

Cookie sets made by the app were sliced with Bambu Studio and every part was read back from the G-code. The filament, colour, plate, temperatures, 100 % fill, three walls and "no supports" that were chosen or asked for reach the printer's file. Four things did not, and are fixed:

- **Fixed: Ultra fine detail printed the picture and the cutting edge coarse** (0.4 mm nozzle). The last 5 mm of the cutter had the 0.16 mm layers of its walls, and the picture 0.13 mm, coarser than Fine detail. Whole layers of 0.08 mm do not fit in 5 mm or 3 mm, the planner made them 0.079 mm, found that too thin for the printer and dropped the fine zone. They are now 0.081 mm.
- **Fixed: a handle in a set saved with print settings** had the layers of the set (0.12 and 0.24 mm in Fine detail) in place of its own (V7.1 "Printing handles": 0.08 mm up to the back of the stamp, 0.20 mm above). It now keeps its own in every quality, with a 0.4 mm nozzle. On a plate with two filaments Bambu Studio wants the same layers for every part, so there it cannot, and the page says so.
- **Fixed: a cookie set with no filament chosen** was saved for Bambu PLA Basic. It is now saved for Bambu PLA Tough+, as the standard asks, and the pages name it. Designs without cookie parts keep PLA Basic.
- **Fixed: handles saved on their own** now also have the 0.004 mm resolution and 0.010 mm gap closing of section 4 of R23.5.
- **Fixed words:** the printer page said that the file holds shapes only when it holds print settings; the save page promised a file of their own for handles that are in the file of the stamps; the phone page said "Fine detail" for every quality.
- New: `tools/bambu/check-cookie-set.ts` makes, saves and slices sets and compares each part with the choice and the standard. Four sets in the usual run, every way to save with `--all`.
- The standard itself is unchanged. Its A1 cutter recipe (R23.5 section 4.1) is not what the app's qualities print; the check lists this as open.

## Test results

### 2026-12-22 - Cookie sets read back from sliced files, Windows, Bambu Studio 02.09.02.65

Slicing only. Nothing was printed, and no fit or print quality follows from this.

- `check-cookie-set.ts --all`: 24 cases, 26 files: a ready-made shape, words and the jumpsuit picture; A1 and X2D; 0.4 and 0.2 mm nozzle; PLA Tough+, PETG HF, an own filament, two colours and two materials; Fast, Fine detail, Ultra fine detail and Shapes only; stamps and cutters apart; handles only; the stamp for two nozzles. No warning from Bambu Studio, and no setting that it lists again was changed.
- Before the fixes the check found the handle layers in every set with a 0.4 mm nozzle, the Ultra zones on both printers and the filament of a new design. After them no value is wrong; 48 are listed for a decision.

  | Fine detail, A1, 0.4 mm, PLA Tough+ | Asked | In the G-code |
  |---|---|---|
  | Filament, nozzle, bed | GFA10, 245 °C, 65 °C | the same |
  | Fill, walls, supports | 100 %, 3, none | 98.7 to 100.1 % of the part's volume, 3, none |
  | Cutter, 0 to 12 mm and last 5 mm | finer and slower at the end | 0.24 mm, then 0.119 mm; outer wall at most 200, then 60 mm/s |
  | Handle, up to 2.12 mm and above | 0.08 and 0.20 mm | 0.08 and 0.199 mm (before: 0.12 and 0.24) |
  | Ultra fine detail: last 5 mm, picture | finer than the walls | 0.081 mm both (before: 0.159 and 0.132) |

- **Open, not changed:** the cutter recipe of section 4.1 against the app's qualities (A1: 200 mm/s walls low down where it asks 35 to 65, and 60 mm/s in the last 5 mm where it asks 30 and 22); handles on a plate with two filaments; the height table for two nozzles, which was made for a hole of 2.00 mm where that of V7.1 is 2.50 mm deep.
- Unit tests: `cookieSet.test.ts` (new), `printopt.test.ts`, `project.test.ts` and `handles.test.ts`; 8 tests fail on the code before. 215 tests in the printing, planning and 3MF folders passed. Typecheck and lint passed.
- Browser tests in Chrome: 48 passed (export-quality, phone, simple-finish, save-extras, together, printing, export, handles, my-filaments).
- Not run: the whole unit and browser suites, printing, the P1 profile audit, and Bambu Studio's own window.

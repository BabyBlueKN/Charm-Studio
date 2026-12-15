## Changelog

### 2026-12-15 — Filament library: choose the filament you own (W-22)

- **Every Bambu Lab filament**: 51 products and 342 colours (was 24 and 246), including ABS, ASA, PC, nylon, TPU and the 7 support materials, which are marked as support.
- **Ten other brands** (owner's list, 2026-12-15): 318 products and 2,979 colours from Polymaker (PolyLite, PolyTerra, Panchroma, Fiberon, G-Flex and its other lines), eSUN, SUNLU, Overture, Elegoo, Hatchbox, 3D-Fuel, Creality, Voxel PLA and Prusament. Several-colour, gradient and see-through spools keep their marks. Glow and wood-filled colours are filaments of their own, because they wear or block a nozzle. Any other brand can be added as a custom filament; the extractor takes a new brand from a list.
- **The right settings in the saved Bambu Studio project.** For each filament, printer and nozzle the app takes the first of: Bambu Studio's own preset for it; the maker's published preset; the profile the maker names, with the maker's values; the OrcaSlicer library; Bambu Studio's general settings for the same material, kept within the temperatures listed for the filament. If none exists, it says so and the file is not made. The picker says in one sentence whose settings are used, with a link.
- **New picker** on the Filaments tab: search by brand, name or colour, brand and material lists, recently used, and colours shown with their names. The other brands load only when it opens or when a project uses one.
- New warning when a material is usually printed in a closed printer and the chosen printer is open. Filled, wood and glow filaments are refused on a 0.2 mm nozzle unless a preset was made for it.
- The custom filament fix (TPU, ABS and ASA no longer on PLA settings) has its own change file and commit, `797f4d2`.
- Unchanged: the manufacturing defaults and the standard cookie set, which still saves shapes only. A filament chosen for such a set does not reach its file.
- Tools: `tools/catalog/extract-vendors.ts` (data), `tools/catalog/report.ts` (table by brand), `tools/bambu/check-filaments.ts` (Bambu Studio check).

## Test results

### 2026-12-15 · W-22 filament library (branch `claude/w22-filaments-bf98ae`)

Nothing was printed. The settings are their source's recommendation.

- `vendors.test.ts` (24), `filamentSearch.test.ts` (5) and new cases in `catalog.test.ts` and `project.test.ts`: valid colours, unique ids, counts per brand, the order of sources, bed and nozzle limits on all 16 printers, G-Flex, the numbers shown equal to the numbers exported for every product and printer, no flow limit above the base preset, and custom filaments on their own material (regression).
- `tools/validate/catalog.py`: 125 of 125 against the Bambu Studio profile release the data was made from (02.09.00.89). Against the installed, older profiles (02.09.00.74) 93 checks fail, because that version lacks the P3C printer and differs in other presets.
- `tools/bambu/check-filaments.ts`, Bambu Studio command line: 22 of 22 sample projects (every kind of source, eight printers, 0.2, 0.4 and 0.6 mm nozzles) opened and sliced; 135 to 138 filament settings per file were the same in the project Bambu Studio saved, and the nozzle and bed temperatures were found in the G-code. `filament_prime_volume` is left out: the command line raises it to 45 for Bambu's own presets too.
- Size and speed, production build in Chrome: vendor data 415 kB (45 kB compressed), not requested at start; the picker shows every brand 0.10 to 0.24 s after it opens (five runs), with one or two tasks of 55 to 99 ms on the page. Maker presets 719 kB, loaded only by the export worker. The Bambu catalogue grew from 28 to 48 kB compressed.
- Full Chrome run, once: 95 passed, 14 skipped, 1 failed. The failure was the jumpsuit acceptance test, which timed out waiting for a button while the computer was shared with other suites (8.1 min); it passed when repeated alone (1.9 min). Full unit run: 708 passed, 5 skipped, 1 failed (`cutter.test.ts`, piece gaps); that file passed alone, 16 of 16. After these runs one filament was corrected (Fiberon PETG-rCF08 is carbon-filled) and only the catalogue and export tests were run again. Typecheck, lint and build clean.
- Looked at in light and dark at 1024 × 768; the picker passes the axe WCAG A and AA checks in both.
- Not tested: the Bambu Studio window (only its command line), the P3C printer in Bambu Studio, browsers other than Chrome, and any real print.

Where the settings come from, by brand (a product can use more than one source, depending on the printer and nozzle; "none" means no printer has settings):

| Brand | Products | Colours | Bambu Studio preset | Maker's preset | Profile the maker names | OrcaSlicer library | General settings | None |
|---|---|---|---|---|---|---|---|---|
| Polymaker | 82 | 634 | 11 | 52 | 1 | 28 | 41 | 3 |
| eSUN | 45 | 444 | 1 | 0 | 0 | 5 | 35 | 5 |
| SUNLU | 61 | 581 | 6 | 0 | 0 | 6 | 49 | 6 |
| Overture | 27 | 378 | 2 | 0 | 0 | 11 | 16 | 0 |
| Elegoo | 26 | 245 | 0 | 0 | 0 | 23 | 3 | 0 |
| Hatchbox | 18 | 207 | 0 | 0 | 0 | 0 | 18 | 0 |
| 3D-Fuel | 9 | 170 | 0 | 0 | 0 | 4 | 7 | 0 |
| Creality | 26 | 170 | 0 | 0 | 0 | 0 | 26 | 0 |
| Voxel PLA | 2 | 34 | 0 | 0 | 2 | 0 | 0 | 0 |
| Prusament | 22 | 116 | 0 | 0 | 0 | 0 | 19 | 3 |
| Bambu Lab | 51 | 342 | 51 | - | - | - | - | 0 |

No settings on any printer, so the picker hides them until asked and the export refuses them:

- Polymaker PC-ABS (PC-ABS): Bambu Studio has no general settings for PC-ABS.
- Polymaker PC-PBT (PC-PBT): Bambu Studio has no general settings for PC-PBT.
- PolyMide CoPA (PA): The temperatures listed for it are far from Bambu Studio's general settings, so none are offered.
- eSUN ABS+CF (ABS-CF): Bambu Studio has no general settings for ABS-CF.
- eSUN PET (PET): Bambu Studio has no general settings for PET.
- eSUN PLA-LW (PLA): It foams while printing, so general settings do not suit it.
- eSUN TPE-83A (TPE): Bambu Studio has no general settings for TPE.
- eSUN TPU-LW (TPU): It foams while printing, so general settings do not suit it.
- SUNLU PA6 Easy PA (PA): The temperatures listed for it are far from Bambu Studio's general settings, so none are offered.
- SUNLU PA6-GF (PA-GF): Bambu Studio has no general settings for PA-GF.
- SUNLU PC-ABS (PC-ABS): Bambu Studio has no general settings for PC-ABS.
- SUNLU PCL (PCL): Bambu Studio has no general settings for PCL.
- SUNLU PEEK (PEEK): Bambu Studio has no general settings for PEEK.
- SUNLU PVB (PVB): Bambu Studio has no general settings for PVB.
- Prusament PC-CF (PC-CF): Bambu Studio has no general settings for PC-CF.
- Prusament PEI 1010 (PEI): Bambu Studio has no general settings for PEI.
- Prusament PVB (PVB): Bambu Studio has no general settings for PVB.

Left out of the data: 13 products without any colour listed (among them Overture PC, Overture PLA Plus and Elegoo PET-CF), 2 the source marks as discontinued, 1 doubtful entry ("Metallic Polylite Silk ABS", the same two colours as PolyLite Metallic ABS), and Prusament colours that repeat a product of their own (silk blends, rPLA, recycled, Magnetite, Tungsten, NFC); the rPLA colour Risotto has no entry of its own and is missing. Temperatures behind the general settings come from the Open Filament Database, a community source, not from the maker directly.

### 2026-12-15 · Reviewed and joined with the redesign and the cookie set copy fix

- Full unit run: 783 passed, 5 skipped. Typecheck, lint and build clean. Production build check: 5 passed.
- Chrome: `filament-picker`, `printing`, `simple-finish` and `visual`, 16 passed; the first two again with Verdana in place of the system font, 8 passed. The full browser suite was not run again here; CI runs it.
- `tools/bambu/check-filaments.ts` on the joined version: 22 of 22 sample projects opened and sliced in Bambu Studio with their settings unchanged.

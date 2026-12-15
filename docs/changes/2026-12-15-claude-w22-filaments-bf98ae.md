## Changelog

### 2026-12-15 — Filament library: choose the filament you own (W-22)

- **Every Bambu Lab filament**: 51 products and 342 colours (was 24 and 246), including ABS, ASA, PC, nylon, TPU and the 7 support materials, which are marked as support.
- **26 other brands**: 588 products and 5,509 colours from Polymaker (PolyLite, PolyTerra, Panchroma, Fiberon, G-Flex), eSUN, SUNLU, 3D-Fuel, Voxel PLA, Overture, Elegoo, Hatchbox, Prusament, Creality, Inland, JAYO, Anycubic, Eryone, Amazon Basics and 11 more. Several-colour, gradient and see-through spools keep their marks.
- **The right settings in the saved Bambu Studio project.** For each filament, printer and nozzle the app takes the first of: Bambu Studio's own preset for it; the maker's published preset; the profile the maker names, with the maker's values; the OrcaSlicer library; Bambu Studio's general settings for the same material, kept within the temperatures listed for the filament. If none exists, it says so and the file is not made. The picker says in one sentence whose settings are used, with a link.
- **New picker** on the Filaments tab: search by brand, name or colour, brand and material lists, recently used, and colours shown with their names. The other brands load only when it opens or when a project uses one.
- New warning when a material is usually printed in a closed printer and the chosen printer is open. Filled, wood and glow filaments are refused on a 0.2 mm nozzle unless a preset was made for it.
- **Fixed:** a custom TPU, ABS or ASA filament was exported on Bambu's general **PLA** settings. It now uses the general settings of its own material, or is refused with the reason.
- Unchanged: the manufacturing defaults and the standard cookie set, which still saves shapes only. A filament chosen for such a set does not reach its file.
- Tools: `tools/catalog/extract-vendors.ts` (data), `tools/catalog/report.ts` (table by brand), `tools/bambu/check-filaments.ts` (Bambu Studio check).

## Test results

### 2026-12-15 · W-22 filament library (branch `claude/w22-filaments-bf98ae`)

Nothing was printed. The settings are their source's recommendation.

- `vendors.test.ts` (22), `filamentSearch.test.ts` (5) and new cases in `catalog.test.ts` and `project.test.ts`: valid colours, unique ids, counts per brand, the order of sources, bed and nozzle limits on all 16 printers, G-Flex, the numbers shown equal to the numbers exported for every product and printer, no flow limit above the base preset, and custom filaments on their own material (regression).
- `tools/validate/catalog.py`: 125 of 125 against the Bambu Studio profile release the data was made from (02.09.00.89). Against the installed, older profiles (02.09.00.74) 93 checks fail, because that version lacks the P3C printer and differs in other presets.
- `tools/bambu/check-filaments.ts`, Bambu Studio command line: 18 of 18 sample projects (every kind of source, seven printers, 0.2, 0.4 and 0.6 mm nozzles) opened and sliced; 135 to 138 filament settings per file were the same in the project Bambu Studio saved, and the nozzle and bed temperatures were found in the G-code. `filament_prime_volume` is left out: the command line raises it to 45 for Bambu's own presets too.
- Size and speed, production build in Chrome: vendor data 563 kB (75 kB compressed), shown 0.11 to 0.15 s after opening the picker, with one 57 to 71 ms task on the page; not requested at start. Maker presets 719 kB, loaded only by the export worker. The Bambu catalogue grew from 28 to 48 kB compressed.
- @@SUITE@@
- Looked at in light and dark at 1024 × 768; the picker passes the axe WCAG A and AA checks in both.
- Not tested: the Bambu Studio window (only its command line), the P3C printer in Bambu Studio, browsers other than Chrome, and any real print.

Where the settings come from, by brand (a product can use more than one source, depending on the printer and nozzle; "none" means no printer has settings):

| Brand | Products | Colours | Bambu Studio preset | Maker's preset | Profile the maker names | OrcaSlicer library | General settings | None |
|---|---|---|---|---|---|---|---|---|
| Polymaker | 83 | 636 | 11 | 52 | 1 | 28 | 42 | 3 |
| eSUN | 45 | 444 | 1 | 0 | 0 | 5 | 35 | 5 |
| SUNLU | 61 | 581 | 6 | 0 | 0 | 6 | 49 | 6 |
| 3D-Fuel | 6 | 170 | 0 | 0 | 0 | 4 | 4 | 0 |
| Voxel PLA | 2 | 34 | 0 | 0 | 2 | 0 | 0 | 0 |
| Overture | 25 | 378 | 2 | 0 | 0 | 11 | 14 | 0 |
| Elegoo | 24 | 245 | 0 | 0 | 0 | 23 | 1 | 0 |
| Hatchbox | 17 | 207 | 0 | 0 | 0 | 0 | 17 | 0 |
| Prusament | 22 | 132 | 0 | 0 | 0 | 0 | 19 | 3 |
| Creality | 26 | 170 | 0 | 0 | 0 | 0 | 26 | 0 |
| Inland | 14 | 149 | 0 | 0 | 0 | 0 | 14 | 0 |
| JAYO | 10 | 85 | 0 | 0 | 0 | 2 | 8 | 0 |
| Anycubic | 15 | 131 | 0 | 0 | 0 | 0 | 15 | 0 |
| Eryone | 54 | 367 | 0 | 0 | 0 | 0 | 45 | 9 |
| Amazon Basics | 4 | 40 | 0 | 0 | 0 | 0 | 4 | 0 |
| Amolen | 28 | 300 | 0 | 0 | 0 | 0 | 26 | 2 |
| Atomic Filament | 9 | 180 | 0 | 0 | 0 | 0 | 7 | 2 |
| colorFabb | 16 | 127 | 0 | 0 | 0 | 0 | 14 | 2 |
| Cookiecad | 9 | 100 | 0 | 0 | 0 | 0 | 9 | 0 |
| Flashforge | 18 | 178 | 0 | 0 | 0 | 0 | 18 | 0 |
| Geeetech | 11 | 109 | 0 | 0 | 0 | 0 | 11 | 0 |
| Kingroon | 12 | 98 | 0 | 0 | 0 | 0 | 12 | 0 |
| MatterHackers | 11 | 164 | 0 | 0 | 0 | 0 | 7 | 4 |
| Numakers | 6 | 33 | 0 | 0 | 0 | 1 | 5 | 0 |
| Protopasta | 40 | 287 | 0 | 0 | 0 | 0 | 38 | 2 |
| TINMORRY | 20 | 164 | 0 | 0 | 0 | 0 | 16 | 4 |
| Bambu Lab | 51 | 342 | 51 | - | - | - | - | 0 |

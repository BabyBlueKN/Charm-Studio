## Changelog

### 2026-12-23 - The print order of painted parts, in the 3D Editor too (CX-52b)

- **Printing, Plates, and the pages that save for Bambu Studio ask for the print order** when a design has several parts and one of them is painted in several filaments: all parts together, one part on each plate, or one part after another with a purge piece in three sizes. The words are those of the 3D Splitter; the choice is kept in this browser, apart from the splitter's.
- All parts together saves the plates as they are arranged, as before. The other two give the file a layout of its own, with parts in one colour on plates of their own colour; the design does not change. After saving, the page says on how many plates, and how many grams go to waste.
- Not offered with a cookie part in the design, or for a file that is saved with its own print settings: those stay exactly as they are.
- The layout is now one piece of code for splitter and editor (`packages/bambu3mf/src/order.ts`). The purge piece can follow layers of different heights, such as a 0.2 mm first layer under 0.08 mm layers, and the number of solid layers comes from the print profile.
- **The purge piece goes on for one layer above the last layer with several filaments**, in the splitter too, when the part goes on above it. That layer can need a last change, whose first plastic went into the part, found with 0.28 mm layers. Files with a purge piece can therefore have one more layer in it than before; a part that has several filaments up to its top keeps the piece it had.
- `tools/bambu/purge-check.ts` now counts changes of filament on the X2D, which names the nozzle in them.

## Test results

### 2026-12-23 · Print order in the 3D Editor · Bambu Studio's command line · Windows

- A plain test figure of 57 mm in three filaments (two PLA, one PETG), twice, saved from the editor in Chrome and sliced. What is printed first after a change of filament:

| Printer, nozzle, strategy | Print order | Changes | First plastic goes into | Median before the part | Filament, time |
|---|---|---|---|---|---|
| A1, 0.2, Intelligent | after another, normal | 1148 | piece 1148 | 53 mm³ | 707 g, 138.1 h |
| A1, 0.2, Intelligent | after another, small | 1148 | piece 1148 | 14 mm³ | 603 g, 120.6 h |
| A1, 0.2, Intelligent | one on each plate | 2 × 544 | tower, always | 40 mm³ | 617 g, 124.2 h |
| A1, 0.2, Intelligent | together | 592 | tower, always | 39 mm³ | 344 g, 68.5 h |
| A1, 0.4, Intelligent | after another, normal | 584 | piece 584 | 53 mm³ | 372 g, 22.1 h |
| A1, 0.4, 0.08 mm layers | after another, normal | 1710 | piece 1710 | 44 mm³ | 1014 g, 72.6 h |
| A1, 0.4, 0.28 mm layers | after another, normal | 500 | piece 500 (before the added layer: 498, part 2) | 62 mm³ | 334 g, 19.2 h |
| A1, 0.4, 0.28 mm layers, splitter code | after another, normal | 552 | piece 551, support 1 | 62 mm³ | 209 g, 15.1 h |
| A1, 0.4, 0.20 mm layers, splitter code | after another, normal | 754 | piece 752, support 2 | 44 mm³ | 246 g, 20.3 h |
| X2D, 0.4, Intelligent | after another, normal | 584 | piece 583, brim 1 | 53 mm³ | 290 g, 12.2 h |

- A cookie set saved with the code before and after, with "one after another" chosen in this browser: every file inside the 3MF is the same byte for byte in Fast, Fine and Ultra fine detail and as shapes only; only the time in the ZIP differs. The figure files of the splitter code were compared the same way for two printers and four orders before the purge piece got its added layer: the same.
- Unit tests of `packages/bambu3mf`, `apps/web/src/printing` and `plates.test.ts`: 150 passed, one of them over layers of 0.08 to 0.28 mm. Chrome: `print-order.spec.ts`, the export, printing, mesh paint, file settings and finishing tests (30), and the splitter's CX-52 test passed. Full suites run in CI.
- The splitter files are of plain test figures (`purge-check.ts`, with `--strategy max-speed` for 0.28 mm; the splitter itself always uses the balanced strategy).
- Not printed: clean colours, and that a tall piece stands, are NOT TESTED.

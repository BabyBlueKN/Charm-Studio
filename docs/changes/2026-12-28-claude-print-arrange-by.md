## Changelog

### Print: ways to arrange the parts

- "Print several files" now offers ways to arrange the parts: fewest plates, by colour, small parts together, by height, by figure, and fastest. Each shows its plates, changes of filament, waste, time and filament before it is taken, and one Undo goes back. Parts that are held stay where they are.
- Small parts can have a file of their own for a 0.2 mm nozzle, also when only small parts are printed. Where files are for different nozzles, each name says its nozzle.
- A second printer can take a share of the parts, so that both are done early. Each printer gets a file, and a part can be sent to the other one in the list. A part that fits only one of the two goes there; one that fits neither is named.
- A hair band is laid on the side that faces the back of the head, not on its ends. A band is open where the head goes through, so a bowl that is pressed flat is not taken for one.
- PETG is never picked by itself for a colour, also when nothing else is at home. It is used when it is chosen by hand.
- Fixed: the time and weight shown for plates printed by colour left out most of every part but the first of its colour, and counted the rest as waste.

## Test results

### Ways to arrange parts, 2026-12-28

- `packages/bambu3mf/test/arrange.test.ts` (6), `apps/web/src/export/sheetRuns.test.ts` (7), `apps/web/src/print/sheet.test.ts` (9), `packages/mesh/test/flatWay.test.ts` (13), `apps/web/src/printing/spools.test.ts`. Browser: `apps/web/e2e/print-files.spec.ts` (5), which opens the saved files and reads their printer, nozzle, filament and layer height.
- The estimate against Bambu Studio's own figures, real parts: three colours on one A1 plate 4.71 h and 77 g (sliced 4.76 h, 81 g), the same parts by colour on three plates 4.91 h (5.35 h), four colours on one X2D plate 8.98 h and 90 g (10.70 h, 107 g). So it is 1 to 16 % low; the order of the two A1 ways was right.
- Not tested in print.

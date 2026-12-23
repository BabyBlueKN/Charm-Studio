## Changelog

### 2026-12-22 W-26d: the print settings in a Bambu Studio or OrcaSlicer file

- **3D Editor, Open:** a 3MF made in Bambu Studio or OrcaSlicer now shows its print settings before anything uses them: printer and nozzle, layers, walls, filling, supports, brim, plates, the order of printing, the filaments with their colours, and what holds for one object, one part or some heights only.
- **The choice is yours:** "Only the shapes" (as before, and chosen at first) or "Shapes and print settings". With the settings, the printer, filaments and plates of the file are set up, every part stands where it stood, and "Save for printing" writes the settings into the new file. Printing, Optimise shows them as a strategy of its own, "As in (file)"; any other strategy stops using them.
- **What cannot be used is listed by name,** with its value: settings this app does not carry, unknown values, helper shapes, painted supports and seams, pauses and filament changes at a height, layer heights that follow the shape, brim ears placed by hand, a different kind of plate for one plate, parts beside the plates.
- **Code is shown and left out.** Start-up code and other G-code that differs from Bambu Lab's own is shown as text, with a switch for each, off at first. Programs to run after slicing are shown and can never be turned on; code for another printer cannot be turned on. Code that was turned on is named again when saving, and one button leaves it out.
- **Another printer:** after choosing one, only what fits every printer is used (layers, walls, filling, supports, brim). Speeds, line widths, filament changes and code stay behind, and the app says so. The same holds when the file was made for a printer the app does not know.
- **Parts of one object** are saved as one object again while they stand on one plate, so a part on top of another stays there.
- **Changed for every 3MF:** parts take their names from the slicer's file ("Part 1" before), and helper shapes (which change settings, cut holes or block supports) are opened hidden. Before, they were opened as parts to print.
- **Cookie parts keep their own standard:** a design with cookie parts does not use settings from a file, and says so.
- **Schema 27:** `printing.fromFile` and `filePrint` on a part, only when the settings are used. Older projects open unchanged.
- **Limits:**
  - No OrcaSlicer is installed here, so its files were tried with one made in code only.
  - Bambu Studio may refuse to slice a plate with several filaments and different layer heights. The app warns and saves it.
  - Saving a file again with everything that was in it is W-26e.

## Test results

### 2026-12-22 W-26d: print settings of an opened file

- New `packages/io/test/slicerSettings.test.ts` (7 tests), `packages/document/src/fromFile.test.ts` (5) and `apps/web/src/printing/fromFile.test.ts` (25): a Bambu Studio file, an OrcaSlicer-like file, an unknown printer, a plain 3MF, damaged and over-large settings, hostile texts, two plates, settings for an object, a part and a height range, code on and off, what is used and what is listed, the saved file, schema 26 projects unchanged.
- 12 deliberate faults put into the code one at a time: 11 made a test fail. The twelfth took out a check that was not needed, because the reader refuses a document type without it; that check is gone.
- New `apps/web/e2e/file-settings.spec.ts` (7, Chrome): through the Open window to the saved file; only the shapes by default; code only when turned on; a repaired painted part keeps its filaments; the window in light and dark at 1440 and 1024 px, with no accessibility faults found by axe. The pictures were looked at.
- `tools/bambu/check-file-settings.ts` with Bambu Studio 02.09.02.65, command line only: 44 checks pass. A project it saved itself is opened, used and saved, and it slices the result: walls, filling, brim, supports, seam, ironing, a speed, hole size, 225 °C for one filament, 0.08 mm layers from 2 to 5 mm, settings of one object and one part, and one plate by object are in its G-code or its own saved project. The file's start-up code is there only when it was turned on. It keeps all 126 settings and every word of the lists.
- 24 existing exports (A1 0.2, A1 0.4 and X2D; four strategies; cookie set and plain shapes) are byte for byte the same as on main 5bf004ed.
- Nothing was printed.

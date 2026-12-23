## Changelog

### 2026-12-22 - A project for the smooth PEI plate gets that plate's bed temperature

- **Fixed:** a Bambu Studio project saved for "Smooth PEI Plate / High Temp Plate" was sliced for a Cool Plate, with the bed at 35 °C for PLA in place of 55 to 65 °C, depending on the printer. Bambu Studio does not know that double name, takes a Cool Plate for it and says nothing. It is now saved as `High Temp Plate`, the word it knows.
- The other three plate types were right, and so were all projects for the plates the printers come with (Textured PEI).
- New: `tools/bambu/check-plates.ts` slices one block on every plate type of three printers and reads the plate and the bed temperature from the G-code.

## Test results

### 2026-12-22 - Build plate names, Windows, Bambu Studio's command line

- `tools/bambu/check-plates.ts`, Bambu PLA Basic on the A1, A1 mini and X2D: 6 of 9 plates right before, 9 of 9 now. The three that were wrong are the smooth PEI plate of each printer: 35 °C before; now 65, 60 and 55 °C, as the filament asks.
- `packages/bambu3mf/test/project.test.ts`: every plate type is written with a word Bambu Studio knows; it fails on the code before.
- Not tested: printing, and the plate choice in Bambu Studio's own window.

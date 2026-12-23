## Changelog

### 2026-12-22 W-26e: an opened Bambu Studio project is saved with everything that was in it

- **Same print again:** a 3MF project opened in the 3D Editor with "Shapes and print settings" and saved without a change now gives the same print in Bambu Studio: same plates, places, colours, filament, layers and settings.
- **Kept now, and lost before:**
  - painting: colours finer than one triangle, supports, the start of each layer, rough skin, also on mirrored parts;
  - helper shapes that change settings, cut a hole, keep supports away or ask for them. They stay hidden and go with their part;
  - pauses and changes of filament at a height, and code at a height when it was turned on;
  - layer heights that follow the shape, and brim ears placed by hand;
  - for each plate: its kind of build plate, spiral vase, the order of the filaments, the place of the prime tower and which nozzle prints which filament;
  - how much is flushed between two filaments, copies of one object, and 97 more print settings (223 in place of 126).
- **Only while it is still true:** a part that was turned on its side or taken apart loses its layer heights and brim ears. A plate with changed parts loses its pauses and changes at a height. Other filaments lose the flush amounts.
- **Told before saving:** "Save for printing" says in one line what is not saved from the file. A helper shape says what it does when it is selected, and warns when it is shown, because it is then printed as a part.
- **Never saved:** programs to run after slicing. The code of a pause comes from the printer's own profile, never from the file.
- **Schema 28:** new optional fields in `printing.fromFile` and `filePrint` for the points above. Painting is stored packed. Older projects open unchanged.
- **Not kept, and told:** parts turned off for printing (opened hidden), the message of a pause, changes of colour by hand, settings and build plates this app does not know, painting on triangles that a repair replaced.

## Test results

### 2026-12-22 W-26e: a project before and after it went through the app

- New `tools/bambu/check-round-trip.ts` with Bambu Studio 02.09.02.65, command line only: 24 projects made in code, saved by Bambu Studio itself (one could not be, and is used as made), opened and saved by the app's own code, and both sliced. It compares filament, layers, changes, pauses, times, printed areas and the settings in the G-code, plate by plate.
  - Before this change: 22 of the first 22 projects differed.
  - Now: 22 of 24 are the same in all of these; 17 of them share 100 % of their G-code lines.
  - "together" differs by up to 4 mm of filament in a line type. That is Bambu Studio itself: in eight runs each, the gap infill of the original took 561 to 569 mm and that of the saved file 561 to 570 mm.
  - "tilted" differs by 1 mm in one line type. Its weight, times and set of layer heights are the same.
  - Rough skin is drawn at random by Bambu Studio, so that project is compared more loosely (5 % in a line type).
- `tools/bambu/check-file-settings.ts`: 45 checks pass, with all 223 settings kept.
- New unit tests: `tools/bambu/roundTrip.test.ts` (55), `packages/io/test/trianglePaint.test.ts`, `apps/web/src/state/marks.test.ts`; more in `writer.test.ts`, `slicerSettings.test.ts`, `read3mf.test.ts` and both `fromFile.test.ts`. They cover each thing kept, what goes when a part changes, and hostile values.
- 20 deliberate faults put into the code one at a time: 13 made a test fail at first. Tests for the other 7 were added, and now each fault makes one fail.
- `apps/web/e2e/file-settings.spec.ts` in Chrome: 12 pass. For three of the projects the browser saves the same models, painting and heights as the code that was sliced.
- 28 existing exports (265 files: cookie sets, plain shapes, handles, fine stamps, figures) are byte for byte the same as on main 1eb6a43c.
- A painted shape of 500,000 triangles: 1.5 s to open, 3.6 s to save, measured in Node.
- Whole test suite with other work on the PC: 2094 passed, 9 skipped, 3 stopped at their time limits (two of `packages/mesh`, one of `packages/kernel`, both unchanged here). Run alone, the two passed, and the third passed in 86 s in a copy with a longer limit.
- Browser specs for export, printing, painted meshes and opening shapes: 10 more pass.
- Nothing was printed, and no project from another person was tried.
